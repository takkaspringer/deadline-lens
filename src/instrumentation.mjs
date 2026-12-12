import { normalizeRun, SDK_CAPTURE } from './metrics.mjs';

const kinds = ['release', 'deadline', 'start', 'finish', 'send', 'receive', 'reply', 'timeout', 'error', 'marker', 'work-begin', 'work-end'];
const eventKinds = { release: 'release', deadline: 'deadline', start: 'wake', finish: 'finish', send: 'send',
  receive: 'receive', reply: 'reply', timeout: 'timeout', error: 'error', marker: 'marker', 'work-begin': 'marker', 'work-end': 'marker' };
const integer = (n, low, high) => Number.isSafeInteger(n) && n >= low && n <= high;
const micros = ns => ns == null ? null : Math.floor(ns / 1000);

export function readInstrumentation(raw) {
  const { experimentId, task, workload, target, policy, profile, factor, qnxVersion, system, arch, guestBuild,
    sdkVersion, inputs, periodUs, deadlineUs, loadUs, timeoutUs, priorityLow, priorityMid, priorityHigh, inherit,
    dropped, capacity, eventBytes, events, durationNs } = raw;
  if (raw.clock !== 'CLOCK_MONOTONIC' || raw.unit !== 'ns' || system !== 'QNX' || qnxVersion !== '8.0.0' ||
      !['periodic', 'ipc'].includes(profile) || !['cpu-load', 'inheritance', 'none'].includes(factor) ||
      !['FIFO', 'RR', 'OTHER'].includes(policy) || ![0, 1, -1].includes(inherit) ||
      (factor === 'inheritance' && (profile !== 'ipc' || inherit < 0)) ||
      ![task, workload, target, arch, guestBuild, sdkVersion].every(value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._+():/-]{0,78}$/.test(value)))
    throw new TypeError('Invalid QNX instrumentation metadata, clock or unit.');
  if (!integer(inputs, 1, 4096) || !integer(capacity, 1, 16000) || !integer(dropped, 0, 0xffffffff) ||
      !integer(eventBytes, 1, 256) || !integer(durationNs, 0, 1e14) ||
      !integer(periodUs, 0, 1e6) || !integer(deadlineUs, 1, 2e6) || !integer(loadUs, 0, 30000) ||
      !integer(timeoutUs, 0, 3e6) || ![priorityLow, priorityMid, priorityHigh].every(n => integer(n, 0, 255)) ||
      !Array.isArray(events) || events.length > capacity || (dropped && events.length !== capacity))
    throw new RangeError('Invalid instrumentation bounds or loss count.');

  const rows = Array.from({ length: inputs }, () => ({ marks: new Map(), timeline: [] }));
  for (const data of events) {
    if (!Array.isArray(data) || data.length !== 4) throw new TypeError('Malformed instrumentation event.');
    const [id, kind, at, detail] = data;
    if (!integer(id, 1, inputs) || !kinds.includes(kind) || !integer(at, 0, 1e14) || !integer(detail, -0x80000000, 0x7fffffff) ||
        (!['release', 'deadline'].includes(kind) && at > durationNs)) throw new RangeError('Invalid instrumentation event.');
    const { marks, timeline } = rows[id - 1];
    if (kind !== 'marker' && marks.has(kind)) throw new RangeError(`Duplicate ${kind} for input ${id}.`);
    const planned = ['release', 'deadline'].includes(kind);
    const server = ['receive', 'work-begin', 'work-end'].includes(kind);
    marks.set(kind, at);
    timeline.push({ kind: eventKinds[kind], lane: server ? 'low' : 'high', at: micros(at),
      basis: planned ? 'inferred' : 'observed', ...(kind === 'start' ? { detail } : {}),
      ...(kind === 'marker' || kind === 'error' || kind === 'timeout' ? { code: detail } : {}) });
  }
  let previousRelease = -1;
  const samples = rows.map(({ marks, timeline }, index) => {
    const get = kind => marks.get(kind) ?? null;
    const release = get('release'), deadline = get('deadline'), start = get('start'), finish = get('finish');
    const send = get('send'), receive = get('receive'), reply = get('reply'), timeout = get('timeout');
    const beginWork = get('work-begin'), endWork = get('work-end');
    const error = get('error');
    const order = (a, b) => a != null && b != null && b < a;
    if (order(release, deadline) || order(release, start) || order(start, finish) || order(start, send) ||
        order(send, receive) || order(receive, reply) || order(send, reply) || order(reply, finish) ||
        order(receive, beginWork) || order(beginWork, endWork) || order(endWork, reply) || order(send, timeout) ||
        (timeout != null && (reply != null || finish != null || error != null)) ||
        (error != null && (reply != null || finish != null)) || (release != null && release < previousRelease))
      throw new RangeError(`Contradictory instrumentation clocks for input ${index + 1}.`);
    if (release != null) previousRelease = release;
    const delta = (from, to) => from == null || to == null ? null : micros(to) - micros(from);
    const workStart = profile === 'periodic' ? start : beginWork;
    const workEnd = profile === 'periodic' ? finish : endWork;
    if (workStart != null && workEnd != null) timeline.push({ kind: 'running', lane: profile === 'periodic' ? 'high' : 'low',
      at: micros(workStart), end: micros(workEnd), basis: 'inferred' });
    return { id: index + 1, inputId: `input-${index + 1}`, releaseUs: micros(release), deadlineUs: micros(deadline), wakeAtUs: micros(start),
      sendAtUs: micros(send), receiveAtUs: micros(receive), replyAtUs: micros(reply), finishUs: micros(finish),
      elapsedUs: delta(release, finish), wakeUs: delta(release, start), ipcUs: delta(send, reply), workUs: delta(workStart, workEnd),
      missed: deadline == null ? null : finish != null ? finish > deadline : timeout != null && timeout > deadline ? true : null,
      timeout: timeout != null, failed: error != null, events: timeline.sort((a,b) => a.at - b.at) };
  });
  const status = dropped || samples.some(row => row.missed == null || row.failed || row.timeout || row.wakeAtUs == null ||
      (profile === 'ipc' && (row.ipcUs == null || row.workUs == null))) ? 'partial' : 'complete';
  return normalizeRun({ schema: 'deadline-lens/r3-run/v1', captureSchema: SDK_CAPTURE, source: 'imported-qnx',
    unit: 'us', clock: 'guest-monotonic', id: experimentId, status, durationUs: micros(durationNs),
    softwareVersion: sdkVersion, environment: { qnxVersion, guestBuild, guestArch: arch, clockSource: raw.clock, target },
    instrumentation: { task, profile, factor, dropped, capacity, eventBytes, eventCount: events.length },
    settings: { workloadId: workload, periodUs, deadlineUs, loadUs, timeoutUs, policy, priorityLow, priorityMid, priorityHigh,
      ...(inherit < 0 ? {} : { inherit: Boolean(inherit) }), count: inputs }, samples });
}
