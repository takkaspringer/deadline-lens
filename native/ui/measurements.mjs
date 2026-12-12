export const metrics = ['ipcUs', 'wakeDelayUs', 'workUs', 'jitterUs'];

export function statistics(rows, key) {
  const values = rows.filter(row => key !== 'jitterUs' || row.index !== 0)
    .map(row => row[key]).filter(Number.isFinite).sort((a, b) => a - b);
  const n = values.length;
  if (!n) return null;
  const p = value => values[Math.ceil(n * value) - 1];
  return { n, mean: values.reduce((a, b) => a + b, 0) / n, p50: p(.5), p95: p(.95), p99: p(.99), max: values.at(-1) };
}

export function summarize(rows) {
  return {
    samples: rows.length,
    misses: rows.filter(row => row.miss).length,
    spanUs: rows.length ? rows.at(-1).doneUs - rows[0].releaseUs : 0,
    metrics: Object.fromEntries(metrics.map(key => [key, statistics(rows, key)])),
  };
}

export function validateRecording(value) {
  const runs = value?.runs;
  const events = value?.events;
  const settings = value?.settings;
  if (value?.guest?.system !== 'QNX' || !Array.isArray(events) || !events.length || events.length > 512 ||
      !settings || !['periodUs', 'loadUs', 'high'].every(key => Number.isInteger(settings[key])))
    throw new Error('Invalid QNX experiment file.');
  const fields = [...metrics, 'priority', 'releaseUs', 'wakeUs', 'sendUs',
    'lowStartUs', 'lowEndUs', 'doneUs', 'deadlineUs', 'miss', 'points'];
  for (const mode of ['fixed', 'inherit']) {
    if (!Array.isArray(runs?.[mode]) || runs[mode].length !== events.length ||
        runs[mode].some((row, index) => !row || !events[index] || row.index !== index ||
          row.player !== events[index].player || ![0, 1, 2].includes(row.player) ||
          row.inputUs !== events[index].timeUs || !Number.isInteger(row.inputUs) || row.inputUs < 0 ||
          row.inputUs > 60_000_000 || row.mode !== mode || ![0, 1].includes(row.miss) ||
          fields.some(key => !Number.isSafeInteger(row[key])) ||
          ['middleStartUs', 'middleEndUs', 'middleReadyUs'].some(key => row[key] != null && !Number.isSafeInteger(row[key]))))
      throw new Error('Experiment rows do not match the input sequence.');
  }
  return value;
}

export function csv(result) {
  const fields = [
    'source', 'experimentId', 'startedAt', 'scheduling', 'periodUs', 'loadUs', 'high', 'mode', 'index',
    'inputId', 'inputSource', 'player', 'inputUs', 'releaseUs', 'receivedUs', 'wakeUs', 'sendUs',
    'middleReadyUs', 'middleStartUs', 'middleEndUs', 'lowStartUs', 'lowEndUs', 'doneUs', 'deadlineUs',
    'wakeDelayUs', 'workUs', 'ipcUs', 'jitterUs', 'miss', 'priority', 'points', 'score1', 'score2',
    'reason', 'cue', 'offsetUs', 'grade',
  ];
  const cell = value => {
    if (value == null) return '';
    if (typeof value === 'number') return String(value);
    const input = String(value);
    const text = /^[\s]*[=+\-@]/.test(input) ? "'" + input : input;
    return /[",\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  const lines = [fields.join(',')];
  for (const mode of ['fixed', 'inherit']) {
    for (const row of result.runs[mode]) {
      const event = result.events[row.index];
      const values = { ...result.settings, ...row, source: 'qnx-guest', ...result.experiment,
        inputId: event?.inputId, inputSource: event?.source };
      if (row.receivedUs === row.wakeUs) values.receivedUs = null;
      if (row.index === 0) values.jitterUs = null;
      lines.push(fields.map(name => cell(values[name])).join(','));
    }
  }
  return lines.join('\n') + '\n';
}
