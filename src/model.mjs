export const VERSION = 'r3-rc.2';
export const SOURCES = Object.freeze({
  'educational-simulation': 'SIMULATION · Educational model',
  'host-side-test': 'HOST-SIDE TEST',
  'recorded-qnx': 'RECORDED QNX DATA · User-supplied',
  'imported-qnx': 'IMPORTED DATA · QNX Instrumentation',
  'live-qnx': 'LIVE QNX DATA',
  disconnected: 'DISCONNECTED',
});

export const LIMITS = Object.freeze({
  periodUs: [1000, 1000000], deadlineUs: [500, 2000000], count: [1, 240],
  loadUs: [0, 30000], loadEvery: [1, 240], serviceUs: [100, 30000],
  priorityLow: [1, 63], priorityMid: [1, 63], priorityHigh: [1, 63],
  seed: [0, 4294967295], timeoutUs: [500, 3000000], delayUs: [0, 100000],
  faultEvery: [1, 240], quantumUs: [1000, 10000],
});
export const DEFAULTS = Object.freeze({
  periodUs: 20000, deadlineUs: 10000, count: 24, loadUs: 12000, loadEvery: 1,
  serviceUs: 450, priorityLow: 10, priorityMid: 11, priorityHigh: 12, seed: 42,
  timeoutUs: 32000, delayUs: 0, faultEvery: 4, quantumUs: 3000,
  policy: 'FIFO', input: 'regular', fault: 'none', inherit: false,
});
const choices = { policy: ['FIFO', 'RR'], input: ['regular', 'bursty'],
  fault: ['none', 'delay', 'disconnect', 'duplicate', 'reorder', 'long-work', 'spike'] };
export const PRESETS = Object.freeze([
  { id: 'inversion', en: 'Priority inversion', ja: '優先度逆転', goal: 'One medium-priority job can delay a low-priority IPC server.', goalJa: '中優先度の処理が低優先度IPCサーバーを待たせる様子を比較します。', patch: {} },
  { id: 'idle', en: 'No-load control', ja: '負荷ゼロ対照', goal: 'Remove the medium-priority CPU load and evaluate both policies.', goalJa: '中優先度のCPU負荷を取り除き、両条件を確認します。', patch: { loadUs: 0 } },
  { id: 'deadlines', en: 'Why deadlines matter', ja: 'なぜ期限が重要か', goal: 'An occasional long service exceeds the same deadline under both settings.', goalJa: '一時的な処理時間の増加による期限超過を調べます。', patch: { loadUs: 0, fault: 'long-work', delayUs: 12500 } },
  { id: 'bursty', en: 'Bursty input', ja: '入力集中', goal: 'Cluster arrivals to expose pending requests at the single IPC server.', goalJa: '入力を集中させ、IPCサーバーのキューを観察します。', patch: { input: 'bursty', loadUs: 4000, serviceUs: 8500 } },
  { id: 'delay', en: 'Communication delay', ja: '通信遅延', goal: 'A modeled delay before receipt consumes time before IPC begins.', goalJa: '受信前の模擬遅延がIPC開始前の時間を消費します。', patch: { fault: 'delay', delayUs: 15000, loadUs: 0 } },
  { id: 'recovery', en: 'Recovery after failure', ja: '切断からの復帰', goal: 'Drop periodic arrivals, mark their timeouts, and continue with later inputs.', goalJa: '一部の入力を欠落させ、タイムアウト後に次の入力を処理します。', patch: { fault: 'disconnect', loadUs: 0 } },
  { id: 'contention', en: 'Periodic CPU contention', ja: '周期的なCPU競合', goal: 'Compare intermittent medium-priority CPU bursts.', goalJa: '中優先度の周期的なCPU負荷の影響を比較します。', patch: { fault: 'spike', loadUs: 2000, delayUs: 12000 } },
]);
export function settings(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Settings must be an object.');
  const value = { ...DEFAULTS, ...input };
  for (const key of Object.keys(input)) if (!(key in DEFAULTS) || !Object.hasOwn(DEFAULTS, key)) throw new RangeError('Unknown setting: ' + key);
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    if (!Number.isInteger(value[key]) || value[key] < min || value[key] > max) throw new RangeError(key + ' must be an integer from ' + min + ' to ' + max);
  }
  for (const [key, options] of Object.entries(choices)) if (!options.includes(value[key])) throw new RangeError('Invalid ' + key);
  if (typeof value.inherit !== 'boolean') throw new TypeError('inherit must be boolean.');
  if (!(value.priorityLow < value.priorityMid && value.priorityMid < value.priorityHigh)) throw new RangeError('Priorities must be strictly ordered: low < middle < high.');
  if (value.timeoutUs < value.deadlineUs) throw new RangeError('Timeout must be at least the deadline.');
  if (value.periodUs * value.count > 120000000) throw new RangeError('Experiment duration limit is 120 seconds.');
  return value;
}
export function preset(id) {
  const match = PRESETS.find(item => item.id === id);
  if (!match) throw new RangeError('Unknown preset.');
  return settings(match.patch);
}

function generator(seed) {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
function sequence(config) {
  const random = generator(config.seed);
  return Array.from({ length: config.count }, (_, index) => {
    const affected = (index + 1) % config.faultEvery === 0;
    const release = config.input === 'bursty'
      ? Math.floor(index / 4) * config.periodUs * 4 + (index % 4) * Math.floor(config.periodUs / 4)
      : index * config.periodUs;
    const delay = affected && config.fault === 'delay' ? config.delayUs
      : affected && config.fault === 'reorder' ? config.periodUs + Math.max(1, config.delayUs) : 0;
    const load = index % config.loadEvery === 0 ? config.loadUs : 0;
    return { id: index + 1, release, arrive: release + delay + Math.floor(random() * 40),
      load: load + (affected && config.fault === 'spike' ? config.delayUs : 0),
      service: config.serviceUs + Math.floor(random() * 24) +
        (affected && config.fault === 'long-work' ? config.delayUs : 0),
      delay, fault: affected && config.fault !== 'none' ? config.fault : null };
  });
}

export function simulate(input = {}, timestamp = () => new Date().toISOString()) {
  const config = settings(input), startedAt = timestamp();
  const plan = sequence(config);
  const samples = plan.map(row => ({
    id: row.id, releaseUs: row.release, deadlineUs: row.release + config.deadlineUs,
    inputAtUs: null, wakeAtUs: null, sendAtUs: null, receiveAtUs: null, replyAtUs: null,
    wakeUs: null, ipcUs: null, workUs: null, jitterUs: null, transportUs: null,
    queueWaitUs: null, queueDepth: null, elapsedUs: null, timeout: false, missed: false, fault: row.fault, events: [],
  }));
  const arrivals = plan.filter(row => row.fault !== 'disconnect').sort((a, b) => a.arrive - b.arrive || a.id - b.id);
  const ready = [], waiting = [];
  let now = 0, order = 0, index = 0, busy = false, operations = 0, highestArrival = 0;
  const stamp = (row, kind, at, lane, detail) => row.events.push({ at, kind, lane, ...(detail == null ? {} : { detail }) });
  const add = (job, lane, left, priority) => ready.push({ job, lane, left, priority, order: order++, quantum: config.quantumUs });
  const dispatch = () => {
    if (busy || !waiting.length) return;
    const next = waiting.shift();
    busy = true;
    add(next, 'low', next.service, config.inherit ? config.priorityHigh : config.priorityLow);
  };
  for (const row of samples) {
    stamp(row, 'release', row.releaseUs, 'high');
    stamp(row, 'deadline', row.deadlineUs, 'high');
    if (row.fault === 'disconnect') stamp(row, 'dropped', row.releaseUs, 'link');
  }
  while (index < arrivals.length || ready.length) {
    if (++operations > 60000) throw new RangeError('Simulation event limit reached. Reduce count or load.');
    if (!ready.length) now = Math.max(now, arrivals[index].arrive);
    while (index < arrivals.length && arrivals[index].arrive <= now) {
      const job = arrivals[index++], row = samples[job.id - 1];
      row.inputAtUs = job.arrive;
      row.transportUs = job.arrive - job.release;
      stamp(row, 'arrival', job.arrive, 'link');
      if (job.id < highestArrival) stamp(row, 'out-of-order', job.arrive, 'link');
      highestArrival = Math.max(highestArrival, job.id);
      if (row.fault === 'duplicate') stamp(row, 'duplicate-ignored', job.arrive, 'link');
      add(job, 'high', 50, config.priorityHigh);
    }
    if (!ready.length) continue;
    let chosen = 0;
    for (let i = 1; i < ready.length; i++) {
      const a = ready[i], b = ready[chosen];
      if (a.priority > b.priority || (a.priority === b.priority && a.order < b.order)) chosen = i;
    }
    const task = ready[chosen], row = samples[task.job.id - 1];
    if (task.lane === 'high' && row.wakeAtUs === null) {
      row.wakeAtUs = now;
      row.wakeUs = now - row.inputAtUs;
      stamp(row, 'wake', now, 'high');
    }
    if (task.lane === 'low' && row.receiveAtUs === null) {
      row.receiveAtUs = now;
      row.queueWaitUs = now - row.sendAtUs;
      stamp(row, 'receive', now, 'low');
      if (config.inherit) stamp(row, 'priority-change', now, 'low', config.priorityHigh);
    }
    const untilArrival = index < arrivals.length ? arrivals[index].arrive - now : Infinity;
    const slice = Math.min(task.left, untilArrival, config.policy === 'RR' ? task.quantum : Infinity);
    row.events.push({ at: now, end: now + slice, kind: 'running', lane: task.lane, detail: task.priority });
    now += slice; task.left -= slice; task.quantum -= slice;
    if (task.left) {
      if (config.policy === 'RR' && task.quantum === 0) {
        task.quantum = config.quantumUs;
        task.order = order++;
      }
      continue;
    }
    ready.splice(chosen, 1);
    if (task.lane === 'high') {
      row.sendAtUs = now;
      row.queueDepth = waiting.length + Number(busy);
      stamp(row, 'send', now, 'high');
      waiting.push(task.job);
      dispatch();
      if (task.job.load) add(task.job, 'middle', task.job.load, config.priorityMid);
    } else if (task.lane === 'low') {
      row.replyAtUs = now;
      row.elapsedUs = now - row.releaseUs;
      row.ipcUs = now - row.sendAtUs;
      row.workUs = task.job.service;
      stamp(row, 'reply', now, 'low');
      busy = false;
      dispatch();
    }
  }
  let prior = null;
  for (const row of samples) {
    if (row.wakeUs !== null && prior !== null) row.jitterUs = Math.abs(row.wakeUs - prior);
    prior = row.wakeUs;
    row.timeout = row.elapsedUs === null || row.elapsedUs > config.timeoutUs;
    row.missed = row.elapsedUs === null || row.replyAtUs > row.deadlineUs;
    if (row.timeout) stamp(row, 'timeout', row.releaseUs + config.timeoutUs, 'link');
    if (row.sendAtUs !== null && row.replyAtUs !== null) {
      row.events.push({ at: row.sendAtUs, end: row.replyAtUs, kind: 'blocked', lane: 'high' });
      if (row.receiveAtUs > row.sendAtUs) row.events.push({ at: row.sendAtUs, end: row.receiveAtUs, kind: 'waiting', lane: 'low' });
    }
    row.events.sort((a, b) => a.at - b.at);
  }
  const digest = JSON.stringify(config).split('').reduce((hash, char) =>
    Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261);
  const identity = 'sim-' + startedAt.replace(/\D/g,'') + '-' + digest.toString(16) + (config.inherit ? '-b' : '-a');
  return { schema: 'deadline-lens/r3-run/v1', id: identity,
    softwareVersion: VERSION, source: 'educational-simulation', unit: 'us', clock: 'simulated-monotonic',
    environment: { model: 'single-core-ipc-v1' }, settings: config,
    durationUs: config.periodUs * config.count, startedAt, endedAt: timestamp(), samples };
}

export function simulatePair(input, timestamp) {
  return { a: simulate({ ...input, inherit: false }, timestamp), b: simulate({ ...input, inherit: true }, timestamp) };
}

