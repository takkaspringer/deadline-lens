import { createWriteStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { withQnxGuest } from '../scripts/run-qnx-lab.mjs';
import { matchConfig } from '../ui/game-rules.mjs';
import { summarize } from '../ui/measurements.mjs';
export { csv } from '../ui/measurements.mjs';

export function conditions(input = {}) {
  if (input == null || typeof input !== 'object' || Array.isArray(input))
    throw new TypeError('Invalid experiment settings.');
  const settings = {};
  for (const [key, fallback, min, max] of [
    ['periodUs', 10000, 5000, 100000], ['loadUs', 12000, 0, 20000],
    ['high', 12, 3, 63], ['count', 24, 1, 240],
  ]) {
    const value = input[key] ?? fallback;
    if (!Number.isInteger(value) || value < min || value > max)
      throw new RangeError(`Invalid ${key} (${min}–${max}).`);
    settings[key] = value;
  }
  settings.deadlineUs = input.deadlineUs ?? settings.periodUs;
  if (!Number.isInteger(settings.deadlineUs) || settings.deadlineUs < 5000 || settings.deadlineUs > 100000)
    throw new RangeError('Invalid deadlineUs (5000–100000).');
  settings.order = input.order ?? 'fixed-first';
  if (!['fixed-first', 'inherit-first'].includes(settings.order)) throw new RangeError('Invalid experiment order.');
  return settings;
}

export function inputIdentity({ inputId, source }, fallback) {
  if (inputId != null && (typeof inputId !== 'string' || !/^[a-z0-9_-]{1,48}$/i.test(inputId)))
    throw new RangeError('Invalid input ID.');
  if (source != null && !['keyboard', 'touch', 'demo', 'cpu', 'replay', 'adapter', 'api', 'fixed'].includes(source))
    throw new RangeError('Invalid input source.');
  return { inputId: inputId ?? fallback, source: source ?? 'api' };
}

export function inputs(value, settings) {
  if (value == null) {
    // Leave idle ticks between requests so one trial's medium burst cannot carry into the next.
    const interval = Math.ceil((settings.loadUs + 50000) / settings.periodUs) * settings.periodUs;
    return Array.from({ length: settings.count }, (_, i) => ({ player: 0, timeUs: i * interval, inputId: 'probe-' + i, source: 'fixed' }));
  }
  if (!Array.isArray(value) || value.length < 1 || value.length > 512) throw new RangeError('Invalid replay length.');
  const known = new Set();
  return value.map((event, index) => {
    if (!event || typeof event !== 'object') throw new RangeError('Invalid replay event.');
    const { player, timeUs } = event;
    if (!Number.isInteger(player) || player < 0 || player > 2 || !Number.isInteger(timeUs) ||
        timeUs < (index ? value[index - 1].timeUs : 0) || timeUs > 60_000_000)
      throw new RangeError('Invalid replay event.');
    const identity = inputIdentity(event, 'replay-' + index);
    if (known.has(identity.inputId)) throw new RangeError('Duplicate replay input ID.');
    known.add(identity.inputId);
    return { player, timeUs, ...identity };
  });
}

export async function session(options, useGuest) {
  return withQnxGuest({ ...options, profile: 'lens' }, async ({ serial, serialLog, buildOutput, emulator }) => {
    const log = createWriteStream(serialLog, { flags: 'wx' });
    serial.pipe(log);
    const lines = createInterface({ input: serial, crlfDelay: Infinity });
    const reader = lines[Symbol.asyncIterator]();
    async function next(timeout = 15000) {
      const timer = setTimeout(() => serial.destroy(new Error('QNX reply timed out.')), timeout);
      try {
        for (;;) {
          const line = await reader.next();
          if (line.done) throw new Error('QNX serial connection closed.');
          if (line.value.startsWith('{')) {
            const message = JSON.parse(line.value);
            if (message.type === 'error') throw new Error(message.message);
            return message;
          }
        }
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      const hello = await next(20000);
      if (hello.type !== 'hello' || hello.system !== 'QNX') throw new Error('QNX greeting missing.');
      const guest = { ...hello, compiler: buildOutput.match(/^ntox86_64-gcc.*$/m)?.[0].trim(), target: 'gcc_ntox86_64' };
      return await useGuest({ guest, emulator, next, send: command => serial.write(command + '\n', 'ascii'), serial });
    } finally {
      lines.close();
      serial.unpipe(log);
      log.end();
      await new Promise((resolve, reject) => {
        if (log.closed) return resolve();
        log.once('close', resolve);
        log.once('error', reject);
      });
    }
  });
}

export async function compare(connection, settings, events, onMessage = () => {}, match = matchConfig()) {
  const { periodUs, deadlineUs, loadUs, high, order } = settings;
  const experiment = {
    experimentId: randomUUID(), startedAt: new Date().toISOString(), scheduling: 'FIFO',
    guestConfiguration: { emulator: connection.emulator, vcpus: 1, memoryMiB: 256, machine: 'pc', cpu: 'max', accelerator: 'tcg' },
    inputSha256: createHash('sha256').update(JSON.stringify(events)).digest('hex'), arms: {},
  };
  const begin = performance.now();
  const replay = events.map(event => `${event.timeUs}:${event.player}`).join(',');
  const runs = {};
  for (const mode of order === 'inherit-first' ? ['inherit', 'fixed'] : ['fixed', 'inherit']) {
    const startedAt = new Date().toISOString();
    connection.send(`RACE3 ${Number(mode === 'inherit')} ${periodUs} ${deadlineUs} ${loadUs} ${high} ${events.length} ${match.modeId} ${match.difficultyId} ${match.seconds ?? 0} ${replay}`);
    const run = await connection.next();
    if (run.type !== 'run' || run.mode !== mode || run.periodUs !== periodUs || run.deadlineUs !== deadlineUs || run.loadUs !== loadUs ||
        run.high !== high || run.count !== events.length || run.modeId !== match.modeId ||
        run.difficultyId !== match.difficultyId) throw new Error('Guest configuration did not match.');
    runs[mode] = [];
    onMessage(run);
    for (const [index, event] of events.entries()) {
      const sample = await connection.next(70000);
      if (sample.type !== 'sample' || sample.index !== index || sample.player !== event.player ||
          sample.inputUs !== event.timeUs) throw new Error('Guest sample did not match replay.');
      const row = { ...sample, mode };
      runs[mode].push(row);
      onMessage(row);
    }
    if ((await connection.next()).type !== 'done') throw new Error('Guest completion missing.');
    experiment.arms[mode] = { startedAt, finishedAt: new Date().toISOString() };
  }
  experiment.finishedAt = new Date().toISOString();
  experiment.hostWallMs = Math.round(performance.now() - begin);
  return { schema: 'deadline-lens/qnx-race/v1', settings, events, runs, guest: connection.guest, match, experiment,
    statistics: Object.fromEntries(Object.entries(runs).map(([mode, rows]) => [mode, summarize(rows)])) };
}
