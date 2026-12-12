import { normalizeRun, QNX_RACE } from './metrics.mjs';

export function readQnxRace(raw) {
  const { guest, events, runs, settings, experiment, match } = raw;
  if (guest?.system !== 'QNX' || guest.release !== '8.0.0' || !match || !settings ||
      experiment?.scheduling !== 'FIFO' || !Array.isArray(events) || events.length < 1 || events.length > 512)
    throw new TypeError('Incomplete QNX race transcript.');
  const { periodUs, loadUs, high } = settings;
  const deadlineUs = settings.deadlineUs ?? periodUs;
  if (![periodUs, loadUs, high, deadlineUs, match.modeId, match.difficultyId].every(Number.isInteger) ||
      periodUs < 5000 || periodUs > 100000 || deadlineUs < 5000 || deadlineUs > 100000 ||
      loadUs < 0 || loadUs > 20000 || high < 3 || high > 63 ||
      match.modeId < 0 || match.modeId > 3 || match.difficultyId < 0 || match.difficultyId > 2)
    throw new RangeError('Invalid QNX workload parameters.');
  const { vcpus, memoryMiB, machine, cpu, emulator } = experiment.guestConfiguration ?? {};
  if (!Number.isInteger(vcpus) || !Number.isInteger(memoryMiB) || typeof emulator !== 'string')
    throw new TypeError('QNX emulator metadata is incomplete.');
  const environment = { qnxVersion: guest.release, guestArch: guest.machine, emulator, vcpus,
    guestBuild: guest.version, clockSource: 'CLOCK_MONOTONIC',
    qemuConfig: `${vcpus} vCPU ${memoryMiB} MiB${machine && cpu ? ` ${machine} ${cpu}` : ''}` };
  function arm(mode) {
    if (!Array.isArray(runs?.[mode]) || runs[mode].length !== events.length)
      throw new TypeError('QNX race is missing rows.');
    const samples = runs[mode].map((row, index) => {
      const input = events[index];
      const stamps = [row?.releaseUs, row?.wakeUs, row?.sendUs, row?.lowStartUs, row?.lowEndUs, row?.doneUs];
      if (!input || !row || row.index !== index || row.mode !== mode || row.player !== input.player ||
          ![0, 1, 2].includes(input.player) || !Number.isSafeInteger(input.timeUs) || input.timeUs > 60_000_000 ||
          row.inputUs !== input.timeUs || row.releaseUs !== input.timeUs ||
          row.deadlineUs !== row.releaseUs + deadlineUs || ![0, 1].includes(row.miss) ||
          stamps.some((stamp, i) => !Number.isSafeInteger(stamp) || stamp < 0 || (i > 0 && stamps[i - 1] > stamp)) ||
          ![row.ipcUs, row.workUs, row.wakeDelayUs, row.jitterUs].every(value => Number.isSafeInteger(value) && value >= 0) ||
          Math.abs(row.workUs - (row.lowEndUs - row.lowStartUs)) > 1 ||
          Math.abs(row.wakeDelayUs - (row.wakeUs - row.releaseUs)) > 1 ||
          !Number.isInteger(row.priority) || row.priority < 1 || row.priority > 63)
        throw new RangeError('QNX sample does not match the guest clock or input sequence.');
      const trace = [];
      const add = (kind, lane, at, end, detail, basis = 'observed') => {
        if (at != null) trace.push({ kind, lane, at, end, detail, basis });
      };
      add('release', 'high', row.releaseUs, null, null, 'inferred');
      add('deadline', 'high', row.deadlineUs, null, null, 'inferred');
      add('wake', 'high', row.wakeUs);
      add('send', 'high', row.sendUs);
      add('blocked', 'high', row.sendUs, row.doneUs, null, 'inferred');
      add('receive', 'low', row.lowStartUs);
      add('running', 'low', row.lowStartUs, row.lowEndUs, row.priority, 'inferred');
      add('reply', 'high', row.doneUs);
      add('running', 'middle', row.middleStartUs, row.middleEndUs, high - 1, 'inferred');
      return { id: index + 1, inputId: input.inputId, inputPlayer: input.player, releaseUs: row.releaseUs,
        deadlineUs: row.deadlineUs, wakeAtUs: row.wakeUs, sendAtUs: row.sendUs, receiveAtUs: row.lowStartUs,
        replyAtUs: row.doneUs, ipcUs: row.ipcUs, workUs: row.workUs, wakeUs: row.wakeDelayUs,
        elapsedUs: row.doneUs - row.releaseUs, jitterUs: index ? row.jitterUs : null,
        timeout: false, missed: Boolean(row.miss), events: trace };
    });
    return normalizeRun({ schema: 'deadline-lens/r3-run/v1', captureSchema: QNX_RACE,
      id: `${experiment.experimentId}-${mode}`, source: 'recorded-qnx', unit: 'us', clock: 'guest-monotonic',
      startedAt: experiment.arms?.[mode]?.startedAt ?? experiment.startedAt,
      endedAt: experiment.arms?.[mode]?.finishedAt ?? experiment.finishedAt,
      durationUs: samples.at(-1).replyAtUs - samples[0].releaseUs,
      settings: { periodUs, deadlineUs, loadUs, loadEvery: 1, count: samples.length,
        priorityLow: high - 2, priorityMid: high - 1, priorityHigh: high, timeoutUs: 2_000_000,
        policy: 'FIFO', workloadId: `qnx-lcg25000-mode${match.modeId}-level${match.difficultyId}-${match.seconds ?? 0}s`,
        inputSha256: experiment.inputSha256, inherit: mode === 'inherit' }, environment, samples });
  }
  return { a: arm('fixed'), b: arm('inherit') };
}
