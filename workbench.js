"use strict";
(() => {
const modules = Object.create(null);
modules["model"] = (() => {
const VERSION = 'r3-rc.2';
const SOURCES = Object.freeze({
  'educational-simulation': 'SIMULATION · Educational model',
  'host-side-test': 'HOST-SIDE TEST',
  'recorded-qnx': 'RECORDED QNX DATA · User-supplied',
  'imported-qnx': 'IMPORTED DATA · QNX Instrumentation',
  'live-qnx': 'LIVE QNX DATA',
  disconnected: 'DISCONNECTED',
});

const LIMITS = Object.freeze({
  periodUs: [1000, 1000000], deadlineUs: [500, 2000000], count: [1, 240],
  loadUs: [0, 30000], loadEvery: [1, 240], serviceUs: [100, 30000],
  priorityLow: [1, 63], priorityMid: [1, 63], priorityHigh: [1, 63],
  seed: [0, 4294967295], timeoutUs: [500, 3000000], delayUs: [0, 100000],
  faultEvery: [1, 240], quantumUs: [1000, 10000],
});
const DEFAULTS = Object.freeze({
  periodUs: 20000, deadlineUs: 10000, count: 24, loadUs: 12000, loadEvery: 1,
  serviceUs: 450, priorityLow: 10, priorityMid: 11, priorityHigh: 12, seed: 42,
  timeoutUs: 32000, delayUs: 0, faultEvery: 4, quantumUs: 3000,
  policy: 'FIFO', input: 'regular', fault: 'none', inherit: false,
});
const choices = { policy: ['FIFO', 'RR'], input: ['regular', 'bursty'],
  fault: ['none', 'delay', 'disconnect', 'duplicate', 'reorder', 'long-work', 'spike'] };
const PRESETS = Object.freeze([
  { id: 'inversion', en: 'Priority inversion', ja: '優先度逆転', goal: 'One medium-priority job can delay a low-priority IPC server.', goalJa: '中優先度の処理が低優先度IPCサーバーを待たせる様子を比較します。', patch: {} },
  { id: 'idle', en: 'No-load control', ja: '負荷ゼロ対照', goal: 'Remove the medium-priority CPU load and evaluate both policies.', goalJa: '中優先度のCPU負荷を取り除き、両条件を確認します。', patch: { loadUs: 0 } },
  { id: 'deadlines', en: 'Why deadlines matter', ja: 'なぜ期限が重要か', goal: 'An occasional long service exceeds the same deadline under both settings.', goalJa: '一時的な処理時間の増加による期限超過を調べます。', patch: { loadUs: 0, fault: 'long-work', delayUs: 12500 } },
  { id: 'bursty', en: 'Bursty input', ja: '入力集中', goal: 'Cluster arrivals to expose pending requests at the single IPC server.', goalJa: '入力を集中させ、IPCサーバーのキューを観察します。', patch: { input: 'bursty', loadUs: 4000, serviceUs: 8500 } },
  { id: 'delay', en: 'Communication delay', ja: '通信遅延', goal: 'A modeled delay before receipt consumes time before IPC begins.', goalJa: '受信前の模擬遅延がIPC開始前の時間を消費します。', patch: { fault: 'delay', delayUs: 15000, loadUs: 0 } },
  { id: 'recovery', en: 'Recovery after failure', ja: '切断からの復帰', goal: 'Drop periodic arrivals, mark their timeouts, and continue with later inputs.', goalJa: '一部の入力を欠落させ、タイムアウト後に次の入力を処理します。', patch: { fault: 'disconnect', loadUs: 0 } },
  { id: 'contention', en: 'Periodic CPU contention', ja: '周期的なCPU競合', goal: 'Compare intermittent medium-priority CPU bursts.', goalJa: '中優先度の周期的なCPU負荷の影響を比較します。', patch: { fault: 'spike', loadUs: 2000, delayUs: 12000 } },
]);
function settings(input = {}) {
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
function preset(id) {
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

function simulate(input = {}, timestamp = () => new Date().toISOString()) {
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

function simulatePair(input, timestamp) {
  return { a: simulate({ ...input, inherit: false }, timestamp), b: simulate({ ...input, inherit: true }, timestamp) };
}


return {VERSION, SOURCES, LIMITS, DEFAULTS, PRESETS, settings, preset, simulate, simulatePair};
})();
modules["metrics"] = (() => {
const { settings, LIMITS, SOURCES } = modules["model"];

const METRICS = ['elapsedUs', 'wakeUs', 'ipcUs', 'workUs', 'jitterUs', 'transportUs', 'queueWaitUs'];
const TIMES = ['releaseUs', 'deadlineUs', 'inputAtUs', 'wakeAtUs', 'sendAtUs', 'receiveAtUs', 'replyAtUs', ...METRICS];
const KINDS = ['release', 'deadline', 'arrival', 'dropped', 'out-of-order', 'duplicate-ignored', 'wake', 'cancelled',
  'running', 'waiting', 'blocked', 'receive', 'priority-change', 'send', 'reply', 'timeout', 'finish', 'error', 'marker'];
const LANES = ['high', 'middle', 'low', 'link'];
const FAULTS = ['delay', 'disconnect', 'duplicate', 'reorder', 'long-work', 'spike'];
const SUBJECT = /^[A-Za-z0-9][A-Za-z0-9 ._()+:-]{0,79}$/;
const SETTING_NAMES = [...Object.keys(LIMITS), 'policy', 'input', 'fault', 'inherit'];
const ENV = {
  'educational-simulation': ['model'], 'host-side-test': ['model'],
  'recorded-qnx': ['qnxVersion', 'emulator', 'guestArch', 'vcpus', 'clockSource'],
  'live-qnx': ['qnxVersion', 'emulator', 'guestArch', 'vcpus', 'clockSource'],
};
const EXPECTED_CLOCK = {
  'educational-simulation': 'simulated-monotonic', 'host-side-test': 'host-monotonic',
  'recorded-qnx': 'guest-monotonic', 'live-qnx': 'guest-monotonic', 'imported-qnx': 'guest-monotonic',
};
const isObject = value => value && typeof value === 'object' && !Array.isArray(value);
const QNX_CAPTURE = 'deadline-lens/qnx-capture/v1';
const QNX_RACE = 'deadline-lens/qnx-race/v1';
const SDK_CAPTURE = 'deadline-lens/instrumentation/v1';
const NATIVE_SETTINGS = ['periodUs','deadlineUs','loadUs','loadEvery','serviceUs','priorityLow',
  'priorityMid','priorityHigh','timeoutUs','policy','inherit','workloadId','inputSha256'];
const NATIVE_ENV = [...ENV['recorded-qnx'],'qemuConfig'];
const RACE_SETTINGS = NATIVE_SETTINGS.filter(key => !['serviceUs', 'inputSha256'].includes(key));
const RACE_ENV = [...NATIVE_ENV, 'guestBuild'];
const SDK_ENV = ['qnxVersion', 'guestBuild', 'guestArch', 'clockSource', 'target'];
const SDK_SETTINGS = ['workloadId', 'periodUs', 'deadlineUs', 'loadUs', 'timeoutUs', 'policy', 'priorityLow', 'priorityMid', 'priorityHigh', 'count'];
const bounded = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const inputKey = row => row.inputId ?? String(row.id);

function alignInputs(a, b) {
  const entries = new Map(a.samples.map(row => [inputKey(row), { id:inputKey(row), a:row, b:null }]));
  for (const row of b?.samples ?? []) {
    const id = inputKey(row), match = entries.get(id);
    if (match) match.b = row;
    else entries.set(id, { id,a:null,b:row });
  }
  return [...entries.values()];
}

function normalizeRun(input, { allowLive = false } = {}) {
  if (!isObject(input) || input.schema !== 'deadline-lens/r3-run/v1') throw new TypeError('Unrecognized run schema.');
  const { id, source, unit, clock } = input;
  if (!Object.hasOwn(SOURCES, source) || source === 'disconnected' || (source === 'live-qnx' && !allowLive))
    throw new TypeError('Source requires a trusted live adapter or explicit non-live label.');
  if (!['us', 'ms'].includes(unit) || clock !== EXPECTED_CLOCK[source]) throw new TypeError('Specify a supported unit and the matching clock domain.');
  if (typeof id !== 'string' || !SUBJECT.test(id)) throw new TypeError('Missing or invalid experiment ID.');
  const status = input.status ?? 'complete';
  const sdk = input.captureSchema === SDK_CAPTURE && source === 'imported-qnx';
  if (!['complete','cancelled','timed-out', ...(sdk ? ['partial'] : [])].includes(status)) throw new TypeError('Invalid run status.');
  const race = input.captureSchema === QNX_RACE && source === 'recorded-qnx';
  const native = race || input.captureSchema === QNX_CAPTURE && source === 'recorded-qnx';
  if ((input.captureSchema != null && !native && !sdk) || (source === 'imported-qnx' && !sdk)) throw new TypeError('Invalid capture provenance.');
  if (!Array.isArray(input.samples) || input.samples.length > 10000 || (!input.samples.length && status === 'complete'))
    throw new RangeError('Complete runs must have 1–10000 samples.');
  const time = (value, label) => {
    if (value == null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 ||
        Math.abs(value * (unit === 'ms' ? 1000 : 1)) > 1e12) throw new RangeError('Invalid ' + label);
    const micros = value * (unit === 'ms' ? 1000 : 1);
    if (Math.abs(micros - Math.round(micros)) > 1e-6) throw new RangeError('Sub-microsecond value for ' + label);
    return Math.round(micros);
  };
  const env = {};
  for (const key of sdk ? SDK_ENV : race ? RACE_ENV : native ? NATIVE_ENV : ENV[source]) {
    const value = input.environment?.[key];
    if (key === 'vcpus') {
      if (Number.isInteger(value) && value >= 1 && value <= 256) env[key] = value;
    } else if (typeof value === 'string' && (key === 'guestBuild' ? /^[\w /:-]{1,80}$/.test(value) : SUBJECT.test(value))) env[key] = value;
  }
  const config = {};
  if (!isObject(input.settings)) throw new TypeError('Run settings must be an object.');
  const sdkLimits = { periodUs:1e6, deadlineUs:2e6, loadUs:30000, timeoutUs:3e6, priorityLow:255, priorityMid:255, priorityHigh:255, count:4096 };
  for (const key of SETTING_NAMES) {
    if (!Object.hasOwn(input.settings, key)) continue;
    const value = input.settings[key];
    if (sdk && Object.hasOwn(sdkLimits, key)) {
      if (!bounded(value, sdkLimits[key])) throw new RangeError('Invalid instrumentation setting: ' + key);
      config[key] = value;
    } else if (sdk && key === 'policy' && value === 'OTHER') config.policy = value;
    else if (native && ['priorityLow','priorityMid','priorityHigh'].includes(key)) {
      if (!Number.isInteger(value) || value < 1 || value > 255) throw new RangeError('Invalid native priority.');
      config[key] = value;
    } else if (key === 'count' && Number.isInteger(value) && value >= 1 && value <= 10000) config[key] = value;
    else config[key] = settings({ [key]: value,
      ...(key === 'priorityHigh' || key === 'priorityMid' || key === 'priorityLow'
        ? { priorityLow: input.settings.priorityLow ?? 1, priorityMid: input.settings.priorityMid ?? 2, priorityHigh: input.settings.priorityHigh ?? 63 } : {}),
      ...(key === 'deadlineUs' || key === 'timeoutUs' ? {
        deadlineUs: input.settings.deadlineUs ?? 500, timeoutUs: input.settings.timeoutUs ?? 3000000,
      } : {}),
    })[key];
  }
  if (native || sdk) {
    const priorities = [config.priorityLow,config.priorityMid,config.priorityHigh].filter(v=>v!=null);
    if (!sdk && priorities.some((v,i)=>i>0 && v<=priorities[i-1])) throw new RangeError('Native priorities must be strictly ordered in this experiment.');
    for (const key of ['workloadId','inputSha256']) {
      const value = input.settings[key];
      const pattern = key === 'inputSha256' ? /^[a-f0-9]{64}$/i : SUBJECT;
      if (value != null && (typeof value !== 'string' || !pattern.test(value))) throw new TypeError('Invalid ' + key);
      if (value != null) config[key] = key === 'inputSha256' ? value.toLowerCase() : value;
    }
  }
  if (config.count != null && (status === 'complete' ? config.count !== input.samples.length : config.count < input.samples.length))
    throw new RangeError('Sample count mismatch.');
  if (source === 'educational-simulation' && SETTING_NAMES.some(key => !Object.hasOwn(config, key)))
    throw new TypeError('Simulation must include its full settings.');
  let instrumentation;
  if (sdk) {
    const { task, profile, factor, dropped, eventCount, capacity, eventBytes } = input.instrumentation ?? {};
    if (!SUBJECT.test(task ?? '') || !['periodic','ipc'].includes(profile) || !['cpu-load','inheritance','none'].includes(factor) ||
        !bounded(dropped,0xffffffff) || !bounded(capacity,16000) || !capacity || !bounded(eventBytes,256) || !eventBytes ||
        !bounded(eventCount,capacity) || (dropped && (status === 'complete' || eventCount !== capacity)) ||
        !SDK_ENV.every(key => Object.hasOwn(env,key)) || !SDK_SETTINGS.every(key => Object.hasOwn(config,key)))
      throw new TypeError('Incomplete instrumentation data.');
    instrumentation = { task, profile, factor, dropped, eventCount, capacity, eventBytes };
  }
  const ids = new Set(), inputs = new Set();
  let events = 0;
  const samples = input.samples.map(s => {
    if (!isObject(s) || !Number.isInteger(s.id) || s.id < 1 || s.id > 10000000 || ids.has(s.id))
      throw new TypeError('Invalid or duplicate sample ID.');
    ids.add(s.id);
    const id = s.inputId ?? String(s.id);
    if ((typeof id !== 'string' && !Number.isSafeInteger(id)) || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(String(id)) ||
        inputs.has(String(id))) throw new TypeError('Invalid or duplicate input ID.');
    inputs.add(String(id));
    const row = { id:s.id, inputId:String(id) };
    if (race) {
      if (![0, 1, 2].includes(s.inputPlayer)) throw new RangeError('Missing QNX input player.');
      row.inputPlayer = s.inputPlayer;
    }
    for (const key of TIMES) row[key] = time(s[key], key);
    if (sdk) { row.finishUs = time(s.finishUs, 'finish'); row.failed = s.failed === true; }
    if (row.releaseUs !== null && row.deadlineUs !== null && row.deadlineUs < row.releaseUs)
      throw new RangeError('Deadline precedes release.');
    for (const [before, after] of [['inputAtUs', 'wakeAtUs'], ['wakeAtUs', 'sendAtUs'], ['sendAtUs', 'receiveAtUs'], ['receiveAtUs', 'replyAtUs']]) {
      if (row[before] !== null && row[after] !== null && row[after] < row[before]) throw new RangeError('Reversed timestamps.');
    }
    if (!sdk && row.releaseUs !== null && row.replyAtUs !== null) {
      if (row.replyAtUs < row.releaseUs) throw new RangeError('Reply precedes release.');
      if (row.elapsedUs !== null && row.elapsedUs !== row.replyAtUs - row.releaseUs) throw new RangeError('Elapsed value contradicts timestamps.');
    }
    if (row.sendAtUs !== null && row.replyAtUs !== null && row.ipcUs !== null &&
        Math.abs(row.ipcUs - (row.replyAtUs - row.sendAtUs)) > (race ? 1 : 0)) throw new RangeError('IPC interval contradicts timestamps.');
    if ([s.timeout,s.missed,s.cancelled].some(flag => flag != null && typeof flag !== 'boolean'))
      throw new TypeError('Outcome flags must be boolean or null.');
    if (s.cancelled && (s.missed != null || s.timeout === true || row.replyAtUs !== null))
      throw new RangeError('A cancelled sample cannot assert a completed outcome or timeout.');
    const finish = sdk ? row.finishUs : row.replyAtUs;
    const fromStamps = finish !== null && row.deadlineUs !== null ? finish > row.deadlineUs
      : !sdk && s.timeout === true && config.timeoutUs != null && config.deadlineUs != null && config.timeoutUs >= config.deadlineUs ? true : null;
    if (typeof s.missed === 'boolean' && fromStamps !== null && s.missed !== fromStamps &&
        !((race || sdk) && finish === row.deadlineUs)) throw new RangeError('Outcome contradicts timestamps.');
    if (sdk && row.releaseUs !== null && finish !== null && (finish < row.releaseUs || row.elapsedUs !== finish - row.releaseUs))
      throw new RangeError('Instrumentation elapsed value contradicts timestamps.');
    if (sdk && status === 'complete' && (row.failed || s.timeout || finish === null || row.releaseUs === null || row.deadlineUs === null ||
        row.wakeUs === null || row.workUs === null || (instrumentation.profile === 'ipc' && row.ipcUs === null)))
      throw new RangeError('Instrumentation claims complete coverage with missing samples.');
    row.cancelled = s.cancelled === true;
    row.timeout = s.timeout ?? null;
    row.missed = row.cancelled ? null : s.missed ?? fromStamps;
    row.queueDepth = s.queueDepth == null ? null : time(s.queueDepth, 'queue depth') / (unit === 'ms' ? 1000 : 1);
    if (row.queueDepth !== null && (!Number.isInteger(row.queueDepth) || row.queueDepth > 10000)) throw new RangeError('Invalid queue depth.');
    row.fault = FAULTS.includes(s.fault) ? s.fault : null;
    if (s.events != null && !Array.isArray(s.events)) throw new TypeError('Events must be an array.');
    row.events = (s.events ?? []).map(e => {
      if (++events > 65000 || !isObject(e) || !KINDS.includes(e.kind) || !LANES.includes(e.lane) ||
          (e.basis != null && !['observed', 'inferred', 'simulated'].includes(e.basis)) || (e.clock != null && e.clock !== clock)) throw new TypeError('Invalid or mixed-clock event.');
      const at = time(e.at, 'event timestamp'), end = time(e.end, 'event end');
      if (at === null || end !== null && end < at) throw new TypeError('Invalid event interval.');
      const basis = source === 'educational-simulation' || source === 'host-side-test' ? 'simulated'
        : e.basis === 'observed' ? 'observed' : 'inferred';
      return { at, ...(end === null ? {} : { end }), kind: e.kind, lane: e.lane, basis,
        ...(sdk && Number.isInteger(e.code) ? { code: e.code } : {}),
        ...(Number.isInteger(e.detail) && e.detail >= 1 && e.detail <= 255 ? { detail: e.detail } : {}) };
    });
    return row;
  });
  const iso = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
    && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
  const startedAt = iso(input.startedAt), endedAt = iso(input.endedAt);
  if (native && ((input.startedAt != null && !startedAt) || (input.endedAt != null && !endedAt)))
    throw new RangeError('Capture wall timestamps must be ISO UTC.');
  if (startedAt && endedAt && endedAt < startedAt) throw new RangeError('Run end precedes start.');
  return { schema: input.schema, id, source, unit: 'us', clock, environment: env, settings: config,
    status, ...(native || sdk ? { captureSchema:input.captureSchema } : {}), ...(sdk ? { instrumentation } : {}),
    softwareVersion: typeof input.softwareVersion === 'string' && SUBJECT.test(input.softwareVersion) ? input.softwareVersion : null,
    startedAt, endedAt, durationUs: time(input.durationUs, 'duration'), samples };
}

function statistics(inputs) {
  const list = inputs.filter(n => typeof n === 'number' && Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (!list.length) return { n: 0, mean: null, p50: null, p95: null, p99: null, max: null };
  const q = p => list[Math.ceil(p * list.length) - 1];
  return { n: list.length, mean: list.reduce((a, b) => a + b, 0) / list.length, p50: q(.50),
    p95: q(.95), p99: q(.99), max: list.at(-1) };
}
function summary(run) {
  const outcomes = run.samples.filter(sample => typeof sample.missed === 'boolean');
  const misses = outcomes.filter(sample => sample.missed).length;
  const timeouts = run.samples.filter(sample => sample.timeout === true).length;
  const metrics = Object.fromEntries(METRICS.map(key => [key, statistics(run.samples.map(sample => sample[key]))]));
  return { count: run.samples.length, outcomeCount: outcomes.length, misses,
    status:run.status ?? 'complete', cancellations:run.samples.filter(s => s.cancelled).length,
    missRate: outcomes.length ? misses / outcomes.length : null, timeouts, metrics,
    maximumQueueDepth: Math.max(0, ...run.samples.map(row => row.queueDepth ?? 0)) };
}

function comparability(a, b, purpose = 'regression') {
  const reasons = [];
  if (a.source !== b.source) reasons.push('Source');
  if (a.clock !== b.clock) reasons.push('Clock domain');
  const native = a.captureSchema === QNX_CAPTURE && b.captureSchema === QNX_CAPTURE;
  const race = a.captureSchema === QNX_RACE && b.captureSchema === QNX_RACE;
  const sdk = a.captureSchema === SDK_CAPTURE && b.captureSchema === SDK_CAPTURE;
  if (a.captureSchema !== b.captureSchema) reasons.push('Capture schema');
  for (const key of sdk ? SDK_ENV : race ? RACE_ENV : native ? NATIVE_ENV : ENV[a.source] ?? []) {
    if (!Object.hasOwn(a.environment, key) || !Object.hasOwn(b.environment, key) ||
        a.environment[key] !== b.environment[key]) reasons.push('Environment: ' + key);
  }
  const required = sdk ? SDK_SETTINGS : race ? RACE_SETTINGS : native ? NATIVE_SETTINGS : SETTING_NAMES;
  const changed = sdk ? a.instrumentation.factor === 'cpu-load' ? 'loadUs' : null : 'inherit';
  const keys = purpose === 'ab' ? required.filter(key => key !== changed) : required;
  for (const key of keys) {
    if (!Object.hasOwn(a.settings, key) || !Object.hasOwn(b.settings, key) ||
        a.settings[key] !== b.settings[key]) reasons.push('Setting: ' + key);
  }
  const expected = purpose === 'ab' ? [false, true] : [a.settings.inherit, a.settings.inherit];
  if (sdk) {
    for (const key of ['task', 'profile', 'factor']) if (a.instrumentation[key] !== b.instrumentation[key]) reasons.push('Instrumentation: ' + key);
    if (a.softwareVersion !== b.softwareVersion) reasons.push('Instrumentation SDK version');
    if (purpose === 'ab' && a.instrumentation.factor === 'inheritance'
      ? a.settings.inherit !== expected[0] || b.settings.inherit !== expected[1] : a.settings.inherit !== b.settings.inherit)
      reasons.push('Inheritance modes');
  } else if (a.settings.inherit !== expected[0] || b.settings.inherit !== expected[1]) reasons.push('Inheritance modes');
  const origin = run => run.samples.reduce((min,s) => s.releaseUs == null ? min : Math.min(min,s.releaseUs), Infinity);
  const aligned = alignInputs(a,b);
  const partial = sdk && (a.status !== 'complete' || b.status !== 'complete');
  const scheduled = partial ? aligned.filter(({a,b}) => a?.releaseUs != null && b?.releaseUs != null) : aligned;
  const left = partial ? scheduled[0]?.a.releaseUs : origin(a), right = partial ? scheduled[0]?.b.releaseUs : origin(b);
  if ((!partial && (!Number.isFinite(left) || !Number.isFinite(right))) || scheduled.some(({a,b}) =>
    a?.releaseUs == null || b?.releaseUs == null || a.releaseUs-left !== b.releaseUs-right)) reasons.push('Input schedule');
  if (race && aligned.some(({a,b}) => a?.inputPlayer !== b?.inputPlayer)) reasons.push('Input player');
  if (race && a.settings.inputSha256 && b.settings.inputSha256 && a.settings.inputSha256 !== b.settings.inputSha256)
    reasons.push('Input digest');
  if (scheduled.some(({a,b}) => a && b && (partial && (a.deadlineUs == null || b.deadlineUs == null) ? false : a.deadlineUs == null || b.deadlineUs == null
      ? a.deadlineUs !== b.deadlineUs : a.deadlineUs-a.releaseUs !== b.deadlineUs-b.releaseUs))) reasons.push('Input deadline windows');
  return { comparable: reasons.length === 0, reasons: [...new Set(reasons)] };
}

const relativeChange = (base, candidate) => candidate - base;
function compareRuns(a, b, purpose = 'regression') {
  const result = comparability(a, b, purpose);
  const base = summary(a), candidate = summary(b);
  const periodic = a.instrumentation?.profile === 'periodic' && b.instrumentation?.profile === 'periodic';
  const measures = { ...(periodic ? { workP99Us: [base.metrics.workUs.p99, candidate.metrics.workUs.p99] }
    : { ipcP99Us: [base.metrics.ipcUs.p99, candidate.metrics.ipcUs.p99] }),
    wakeP99Us: [base.metrics.wakeUs.p99, candidate.metrics.wakeUs.p99],
    maxElapsedUs: [base.metrics.elapsedUs.max, candidate.metrics.elapsedUs.max], missRate: [base.missRate, candidate.missRate] };
  const changes = Object.entries(measures).map(([metric, [from, to]]) => ({
    metric, from, to, delta: !result.comparable || from === null || to === null ? null : relativeChange(from, to),
  }));
  const significant = changes.filter(row => row.delta !== null && Math.abs(row.delta) >
    (row.metric === 'missRate' ? .001 : Math.max(50, Math.abs(row.from) * .05)));
  const insufficient = base.status !== 'complete' || candidate.status !== 'complete' ||
    [base,candidate].some(s => s.outcomeCount !== s.count || s.metrics[periodic ? 'workUs' : 'ipcUs'].n !== s.count || s.metrics.wakeUs.n !== s.count || s.metrics.elapsedUs.n !== s.count);
  const direction = !result.comparable || insufficient || changes.some(row => row.delta === null) ? 'not-comparable'
    : significant.some(row => row.delta > 0) && significant.some(row => row.delta < 0) ? 'mixed'
    : significant.some(row => row.delta > 0) ? 'worse' : significant.some(row => row.delta < 0) ? 'improved' : 'unchanged';
  return { ...result, purpose, direction, insufficient, base, candidate, changes };
}

function budget(run, limits) {
  const values = summary(run);
  const measurements = {
    ipcP95Us:values.metrics.ipcUs.p95, wakeP95Us:values.metrics.wakeUs.p95,
    ipcP99Us: values.metrics.ipcUs.p99, wakeP99Us: values.metrics.wakeUs.p99,
    maxElapsedUs: values.metrics.elapsedUs.max, missRate: values.missRate,
  };
  if (!isObject(limits) || !Object.keys(limits).length) throw new TypeError('At least one budget required.');
  const checks = Object.entries(limits).map(([metric, limit]) => {
    if (!Object.hasOwn(measurements, metric) || typeof limit !== 'number' || !Number.isFinite(limit) ||
        limit < 0 || metric === 'missRate' && limit > 1) throw new TypeError('Invalid budget: ' + metric);
    const actual = measurements[metric];
    const n = metric.startsWith('ipc') ? values.metrics.ipcUs.n : metric.startsWith('wake') ? values.metrics.wakeUs.n
      : metric === 'maxElapsedUs' ? values.metrics.elapsedUs.n : values.outcomeCount;
    const status = actual === null || n < values.count || values.status !== 'complete' ? 'insufficient-data' : actual > limit ? 'over' : 'pass';
    return { metric, limit, actual, n, tailCaution: metric.endsWith('P99Us') && n < 100, status };
  });
  return { status: checks.some(row => row.status === 'insufficient-data') ? 'insufficient-data'
    : checks.some(row => row.status === 'over') ? 'over-budget' : 'pass', checks };
}


return {METRICS, QNX_RACE, SDK_CAPTURE, inputKey, alignInputs, normalizeRun, statistics, summary, comparability, compareRuns, budget};
})();
modules["qnx-race"] = (() => {
const { normalizeRun, QNX_RACE } = modules["metrics"];

function readQnxRace(raw) {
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

return {readQnxRace};
})();
modules["instrumentation"] = (() => {
const { normalizeRun, SDK_CAPTURE } = modules["metrics"];

const kinds = ['release', 'deadline', 'start', 'finish', 'send', 'receive', 'reply', 'timeout', 'error', 'marker', 'work-begin', 'work-end'];
const eventKinds = { release: 'release', deadline: 'deadline', start: 'wake', finish: 'finish', send: 'send',
  receive: 'receive', reply: 'reply', timeout: 'timeout', error: 'error', marker: 'marker', 'work-begin': 'marker', 'work-end': 'marker' };
const integer = (n, low, high) => Number.isSafeInteger(n) && n >= low && n <= high;
const micros = ns => ns == null ? null : Math.floor(ns / 1000);

function readInstrumentation(raw) {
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

return {readInstrumentation};
})();
modules["adapter"] = (() => {
const { normalizeRun, QNX_RACE, SDK_CAPTURE } = modules["metrics"];
const { readQnxRace } = modules["qnx-race"];
const { readInstrumentation } = modules["instrumentation"];

const CAPTURE_SCHEMA = 'deadline-lens/qnx-capture/v1';
const evidenceKeys = ['wake', 'ipc', 'work', 'jitter', 'elapsed', 'transport', 'queueWait'];
const markers = ['release', 'deadline', 'inputAt', 'wakeAt', 'sendAt', 'receiveAt', 'replyAt'];
function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(label + ' must be an object.');
  return value;
}

function fromCapture(capture) {
  if (capture.source !== 'recorded-qnx' || capture.clock !== 'guest-monotonic') {
    throw new TypeError('Provisional capture requires recorded-qnx and guest-monotonic.');
  }
  if (!['us','ms','ns'].includes(capture.unit)) throw new TypeError('Capture unit must be us, ms or ns.');
  if (!Array.isArray(capture.rows) || capture.rows.length > 10000) throw new TypeError('Invalid capture row list.');
  if (!['complete','cancelled','timed-out'].includes(capture.status)) throw new TypeError('Invalid capture status.');
  const unit = capture.unit;
  const unitScale = unit === 'ms' ? 1000 : unit === 'ns' ? .001 : 1;
  function us(value) {
    if (value == null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
      throw new RangeError('Capture timing values must be finite and nonnegative.');
    }
    // Round absolute stamps toward zero before subtracting them. This is also used for recorded durations.
    return Math.floor(value * unitScale + (unit === 'ms' ? 1e-7 : 0));
  }
  const conditions = object(capture.conditions, 'Conditions');
  const environment = object(capture.environment, 'Environment');
  let eventCount = 0;
  const rows = capture.rows.map((entry, index) => {
    const row = object(entry, 'Capture row');
    const stamp = object(row.stamps ?? {}, 'Row stamps');
    const durations = object(row.durations ?? {}, 'Row durations');
    if (row.inputId == null) throw new TypeError('Capture input ID required.');
    if (row.events != null && (!Array.isArray(row.events) || (eventCount += row.events.length)>65000))
      throw new TypeError('Invalid or oversized capture event list.');
    const times = Object.fromEntries(markers.map(key => [key+'Us', us(stamp[key])]));
    const measures = Object.fromEntries(evidenceKeys.map(key => [key+'Us', us(durations[key])]));
    for (const [field, begin, end] of [['elapsed','release','replyAt'],['ipc','sendAt','replyAt']]) {
      const lhs = stamp[begin], rhs = stamp[end], reported = durations[field];
      if (lhs == null || rhs == null) continue;
      if (rhs < lhs || reported != null && Math.abs((rhs - lhs - reported)*unitScale) > (unit === 'ns' ? .001 : .000001)) {
        throw new RangeError('Capture ' + field + ' contradicts stamps.');
      }
      measures[field+'Us'] = times[end+'Us'] - times[begin+'Us'];
    }
    return { id:index+1, inputId:row.inputId, ...times, ...measures,
      timeout:row.timeout, missed:row.missed, cancelled:row.cancelled, queueDepth:row.queueDepth,
      events:(row.events ?? []).map(event => {
        object(event, 'Capture event');
        return { kind:event.kind,lane:event.lane,at:us(event.at),end:us(event.end),basis:event.basis,
          clock:event.clock,detail:event.priority ?? event.detail };
      }) };
  });
  return normalizeRun({ schema:'deadline-lens/r3-run/v1', id:capture.experimentId,
    source:'recorded-qnx', clock:capture.clock, unit:'us', captureSchema:CAPTURE_SCHEMA,
    status:capture.status, settings:Object.fromEntries(Object.entries(conditions).filter(([,v])=>v!=null)), environment, softwareVersion:capture.softwareVersion,
    startedAt:capture.startedAt, endedAt:capture.endedAt, durationUs:us(capture.duration), samples:rows });
}

function importRuns(input) {
  object(input,'Dataset');
  if (input.schema === QNX_RACE || (!input.schema && input.guest?.system === 'QNX' && input.runs && input.experiment))
    return readQnxRace(input);
  const open = item => {
    object(item, 'Run');
    if (item.schema === CAPTURE_SCHEMA) return fromCapture(item);
    if (item.schema === SDK_CAPTURE) return readInstrumentation(item);
    return normalizeRun(item);
  };
  if (Object.hasOwn(input,'a') && !Object.hasOwn(input,'schema')) {
    return { a:open(input.a), b:input.b == null ? null : open(input.b) };
  }
  return { a:open(input), b:null };
}


return {CAPTURE_SCHEMA, importRuns};
})();
modules["doctor"] = (() => {
const { comparability, summary } = modules["metrics"];
const { SOURCES } = modules["model"];

const copy = {
  'capture-loss': [
    'Capture is incomplete', 'The SDK reported lost events or required markers are missing. Unknown outcomes are excluded from the observed miss rate.',
    'Increase fixed buffer capacity or shorten the capture. Verify all input IDs before using these data in CI.', '計測記録に欠落',
    'SDKのマーカーに欠落があるか、必須の観測点がありません。超過率の分母は判定できた入力です。', '固定バッファを増やすか記録を短くし、入力IDを確認してからCIに使います。'],
  'app-error': [
    'Application error markers', 'The external program reported errors for these inputs. The timeline retains the error codes and times.',
    'Check the program’s error paths and repeat under the same settings.', 'アプリケーションエラーの記録',
    '外部プログラムが該当入力でエラーを記録しました。時刻とコードを時系列で確認できます。', '同じ条件でエラー経路を確認し再計測します。'],
  'cpu-treatment': [
    'CPU load changed the observed miss rate', 'The paired schedule and application match. The experiment changed the CPU work budget.',
    'Open a missed input in the loaded run and compare wake and work durations. Reverse run order and repeat.', 'CPU負荷で超過率が変化',
    'アプリと入力時刻は一致し、CPU負荷の条件を変えた実験です。', '負荷条件で超過した入力の起床・処理を比較し、実行順を反転して再測定します。'],
  'cancelled-run': [
    'Measurement stopped early', 'A cancelled or timed-out run cannot qualify as regression evidence.',
    'Preserve the partial samples and repeat with a bounded timeout.', '計測が途中で終了',
    '中止・タイムアウトした実験は性能回帰の合格条件を満たしません。', '途中の標本を保存し、上限時間を設定した上で再実験する。'],
  'residual-wake': [
    'Late wake consumed at least half of the deadline', 'The remaining misses include high wake latency in those same inputs. Check planned release and actual wake before attributing the delay to the IPC server.',
    'Repeat with wake instrumentation and an idle control.', '起床遅延が期限の半分以上を消費',
    '超過が残った同じ入力で起床遅延を観測しました。リリース予定時刻と実際の起床時刻を確認してください。', '起床時刻を記録して負荷ゼロ対照と比較する。'],
  'small-tail': [
    'Small tail sample', 'Below 100 samples, a nearest-rank p99 has fewer than 100 ranks to work with.',
    'Collect repeated runs and report the per-run sample counts.', '末尾統計の標本数',
    '100件未満では最近順位法のp99が少数の上位値に支配されます。', '同条件で再計測し、各回の標本数を残す。'],
  'missing-values': [
    'Incomplete observations', 'Missing values reduce the evidence available for diagnosis.',
    'Check the capture and clock metadata before drawing conclusions.', '観測不足',
    '欠損値があるため原因を絞るための観測が不足しています。', '観測点とクロックの情報を確かめる。'],
  'timeout': [
    'Timeouts', 'The reply was unavailable by the timeout in these samples.',
    'Compare a fault-free run and inspect receive and reply markers.', 'タイムアウト',
    '該当標本ではタイムアウトまでに応答を利用できませんでした。', '対照実験と受信・応答点を確認する。'],
  'transport': [
    'Delivery delay', 'The measured or modeled transport interval consumes part of the deadline.',
    'Use timestamps from one clock domain and compare a local input path.', '配送遅延',
    '計測または模擬した配送区間が期限予算を消費しています。', '同じ時計のタイムスタンプを使い、ローカル入力と比較する。'],
  'queue': [
    'Concurrent requests', 'The server had a request active or pending when these requests were sent.',
    'Compare regular and bursty arrivals at the same average rate.', 'リクエストの滞留',
    '送信時点でサーバーに実行中または保留中の要求がありました。', '平均入力頻度をそろえて平滑入力と集中入力を比べる。'],
  'ipc': [
    'Long IPC interval', 'IPC consumes at least half of the deadline budget in these samples.',
    'Inspect send, receive and reply separately.', 'IPC区間が長い',
    '一部の標本ではIPC区間が期限予算の半分以上を占めています。', '送信、受信、応答の各点を分けて確認する。'],
  'wake': [
    'Late wake', 'Wake delay consumes at least half of the deadline budget.',
    'Hold server work constant and vary scheduler load.', '起床の遅れ',
    '一部の標本では起床遅延が期限予算の半分以上を占めています。', '処理量を固定してスケジューリング負荷を変える。'],
  'work': [
    'Long service', 'Measured or modeled service work consumes at least half the budget.',
    'Inspect work per request with transport and priority held constant.', '処理時間が長い',
    '一部の標本では処理時間が期限予算の半分以上を占めています。', '通信と優先度を固定し、要求ごとの処理に注目する。'],
  'medium-overlap': [
    'Medium-priority overlap', 'A medium-priority interval overlaps the client’s wait before receive.',
    'Repeat with the receiver’s inherited priority toggled.', '中優先度との重なり',
    '受信前のクライアント待ちと中優先度の実行区間が重なっています。', '受信側の優先度継承だけを切り替えて比較する。'],
  'vm': [
    'Virtual environment', 'QEMU adds host scheduling and emulator timing to the setup.',
    'Record QEMU configuration and repeat on the intended target before making timing claims.', '仮想環境',
    'QEMUではホストのスケジューリングとエミュレーションも計測環境の一部です。', 'QEMU条件を記録し、実機の性能判断は対象機で再測定する。'],
  'incompatible': [
    'Conditions differ or are missing', 'The two runs do not isolate the declared experimental change.',
    'Match configuration, environment, clock and input schedule before comparing.', '比較条件の不一致・不足',
    'この2試験では優先度継承の影響を切り分けられません。', '試験条件、環境、時計、入力列をそろえる。'],
  'inheritance': [
    'Compatible with reduced priority inversion', 'Under matched conditions, IPC p99 decreased after the receiver gained inherited priority.',
    'Inspect the paired traces and repeat with the same seed and an idle control.', '優先度逆転の緩和と整合',
    '条件をそろえた比較で、優先度継承側のIPC p99が減少しています。', '同じ入力列と負荷ゼロ対照で繰り返し、時系列も確認する。'],
  'residual': [
    'Deadline misses remain after IPC improves', 'The deadline covers more than the IPC interval. Examine the remaining components.',
    'Check wake latency and transport for the missed sample IDs.', 'IPC改善後も期限超過が残る',
    '期限にはIPC以外の区間も含まれます。残っている区間を調べます。', '該当標本の起床遅延と配送区間を確認する。'],
};
const observationLabels = {
  fixedP99Us:['Fixed-priority IPC p99','固定優先度IPC p99'], inheritedP99Us:['Inherited-priority IPC p99','継承ありIPC p99'],
  inheritedIpcP99Us:['Inherited-priority IPC p99','継承ありIPC p99'], inheritedWakeP99Us:['Inherited-priority wake p99','継承あり起床 p99'],
  inheritedTransportP99Us:['Inherited-priority transport p99','継承あり通信 p99'],
  inheritedDeadlineMisses:['Inherited-priority deadline misses','継承あり期限超過'],
  deadlineUs:['Deadline','期限'], p99Us:['p99','p99'], maxUs:['Maximum','最大'], maxWakeUs:['Maximum wake latency','最大起床遅延'],
  ipcSampleCount:['IPC samples','IPC標本数'], total:['Samples','標本数'], timeouts:['Timeouts','タイムアウト'],
  deadlineMisses:['Deadline misses','期限超過'], maximumQueueDepth:['Maximum queue depth','最大キュー深度'],
  overlapCount:['Overlapping samples','重なりのある標本数'], sameInputCount:['Matching misses','該当入力数'],
  differences:['Difference','比較条件の差'], emulator:['Emulator','エミュレーター'], status:['Run status','実験状態'],
  completedOutcomes:['Known deadline outcomes','判定できた標本数'],
};
function doctorObservation(finding, locale = 'en') {
  return Object.entries(finding.observation).map(([key,value]) => {
    const label=observationLabels[key]?.[locale==='ja' ? 1 : 0] ?? key;
    const measured=typeof value==='number' && key.endsWith('Us') ? (value/1000).toFixed(3)+' ms' : value;
    return label+' · '+(Array.isArray(measured) ? measured.join(' / ') : measured??'—');
  });
}
function doctorText(code, locale = 'en') {
  const text = copy[code], offset = locale === 'ja' ? 3 : 0;
  return { title: text[offset], interpretation: text[offset + 1], next: text[offset + 2] };
}
function diagnose(run) {
  const finding = [];
  const stats = summary(run);
  const margin = run.settings.deadlineUs ?? null;
  const record = (code, severity, rows, observation, count = rows.length) => {
    finding.push({ code, severity, count, sampleIds: rows.slice(0, 30).map(s => s.id), observation });
  };
  const sdk = run.instrumentation;
  if (sdk && stats.status !== 'complete') record('capture-loss','warning', run.samples.filter(s=>s.missed === null),
    { droppedMarkers:sdk.dropped, completedOutcomes:stats.outcomeCount, total:stats.count });
  else if (stats.status !== 'complete') record('cancelled-run','warning',run.samples.filter(s=>s.cancelled),
    { status:stats.status,completedOutcomes:stats.outcomeCount },stats.cancellations);
  const periodic = sdk?.profile === 'periodic';
  const tail = stats.metrics[periodic ? 'workUs' : 'ipcUs'].n;
  if (tail < 100) record('small-tail', 'note', [], { [periodic ? 'workSamples' : 'ipcSampleCount']: tail }, tail);
  const gaps = run.samples.filter(s => s.missed === null || s.wakeUs === null || (!periodic && s.ipcUs === null) || s.workUs === null);
  if (gaps.length) record('missing-values', 'warning', gaps, { total: stats.count });
  const timeouts = run.samples.filter(s => s.timeout);
  if (timeouts.length) record('timeout', 'high', timeouts, { timeouts: stats.timeouts, deadlineMisses: stats.misses });
  if (sdk) {
    const failures = run.samples.filter(s => s.failed);
    if (failures.length) record('app-error', 'high', failures, { total: failures.length });
  }
  for (const [code, field] of [['transport', 'transportUs'], ['ipc', 'ipcUs'], ['wake', 'wakeUs'], ['work', 'workUs']]) {
    if (margin === null) break;
    const relevant = run.samples.filter(s => s[field] !== null && s[field] >= margin / 2);
    if (relevant.length) record(code, relevant.some(s => s.missed) ? 'high' : 'warning', relevant,
      { deadlineUs: margin, p99Us: stats.metrics[field].p99, maxUs: stats.metrics[field].max });
  }
  const queues = run.samples.filter(s => s.queueDepth > 0);
  if (queues.length) record('queue', 'warning', queues, { maximumQueueDepth: stats.maximumQueueDepth });
  const medium = run.samples.flatMap(row => row.events.filter(event => event.kind === 'running' && event.lane === 'middle'
    && (event.basis === 'observed' || event.basis === 'simulated')));
  const ordered = medium.sort((a, b) => a.at - b.at);
  let at = 0, latestEnd = -1;
  const receiving = run.samples.filter(s => s.sendAtUs !== null && s.receiveAtUs > s.sendAtUs)
    .sort((a, b) => a.receiveAtUs - b.receiveAtUs);
  const overlaps = receiving.filter(s => {
    while (at < ordered.length && ordered[at].at < s.receiveAtUs) {
      latestEnd = Math.max(latestEnd, ordered[at].end ?? ordered[at].at);
      at++;
    }
    return latestEnd > s.sendAtUs;
  });
  if (overlaps.length) record('medium-overlap', 'warning', overlaps, { overlapCount: overlaps.length });
  const target = run.environment.emulator ?? run.environment.target;
  if (/qemu/i.test(target ?? '')) record('vm', 'note', [], { emulator: target }, 0);
  return { source: run.source, label: SOURCES[run.source], finding };
}
function diagnosePair(a, b) {
  const match = comparability(a, b, 'ab');
  if (!match.comparable) return [{ code: 'incompatible', severity: 'warning', count: match.reasons.length,
    sampleIds: [], observation: { differences: match.reasons } }];
  const first = summary(a), last = summary(b), before = first.metrics.ipcUs.p99, after = last.metrics.ipcUs.p99;
  if (a.instrumentation?.factor === 'cpu-load' && a.settings.loadUs !== b.settings.loadUs &&
      first.status === 'complete' && last.status === 'complete' && first.missRate !== last.missRate) {
    const name = a.settings.loadUs > b.settings.loadUs ? 'A' : 'B';
    const misses = (name === 'A' ? a : b).samples.filter(row => row.missed);
    return [{ code: 'cpu-treatment', severity: 'warning', arm: name, count: misses.length, sampleIds: misses.slice(0,30).map(s=>s.id),
      observation: { aMisses:first.misses, bMisses:last.misses, aWorkP99Us:first.metrics.workUs.p99, bWorkP99Us:last.metrics.workUs.p99 } }];
  }
  if (before === null || after === null || before <= after * 1.15 || first.status !== 'complete' || last.status !== 'complete' || first.metrics.ipcUs.n !== first.count || last.metrics.ipcUs.n !== last.count) return [];
  const improved = { code: 'inheritance', severity: 'note', count: last.metrics.ipcUs.n, sampleIds: [],
    observation: { fixedP99Us: before, inheritedP99Us: after } };
  const residual = b.samples.filter(sample => sample.missed);
  const lateWake = residual.filter(s=>s.wakeUs != null && (s.deadlineUs == null || s.releaseUs == null ? b.settings.deadlineUs != null && s.wakeUs >= b.settings.deadlineUs/2 :
    s.wakeUs >= (s.deadlineUs-s.releaseUs)/2));
  const wakeFinding = lateWake.length ? [{code:'residual-wake',severity:'warning',count:lateWake.length,
    sampleIds:lateWake.slice(0,30).map(s=>s.id),observation:{maxWakeUs:Math.max(...lateWake.map(s=>s.wakeUs)),sameInputCount:lateWake.length}}] : [];
  return residual.length ? [improved, { code: 'residual', severity: 'warning', count: residual.length,
    sampleIds: residual.slice(0, 30).map(sample => sample.id),
    observation: { inheritedDeadlineMisses: last.misses, inheritedWakeP99Us: last.metrics.wakeUs.p99,
      inheritedIpcP99Us: after, inheritedTransportP99Us: last.metrics.transportUs.p99 } }, ...wakeFinding] : [improved];
}


return {doctorObservation, doctorText, diagnose, diagnosePair};
})();
modules["report"] = (() => {
const { doctorText, diagnose, diagnosePair, doctorObservation } = modules["doctor"];
const { compareRuns, METRICS, summary } = modules["metrics"];
const { SOURCES } = modules["model"];

const names = {
  elapsedUs: ['End-to-end', '全体応答'], wakeUs: ['Wake latency', '起床遅延'], ipcUs: ['IPC response', 'IPC応答'],
  workUs: ['Server work', 'サーバー処理'], jitterUs: ['Interval jitter', '間隔ジッター'],
  transportUs: ['Transport interval', '配送区間'], queueWaitUs: ['Wait before receive', '受信前待ち'],
};
const metricName = (key, locale = 'en') => names[key]?.[locale === 'ja' ? 1 : 0] ?? key;
const escapeHtml = value => String(value ?? '—').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = value => value === null ? '—' : (value / 1000).toFixed(3);
const cell = value => {
  const raw = value == null ? '' : String(value);
  const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
};
function csv(...runs) {
  const head = ['run_id', 'source', 'clock', 'unit', 'inherit', 'sample_id', 'input_id', 'run_status', 'cancelled', 'releaseUs', 'deadlineUs',
    'replyAtUs', ...METRICS, 'queueDepth', 'timeout', 'missed', 'fault'];
  const lines = [head.join(',')];
  for (const run of runs) for (const s of run.samples) lines.push(
    [run.id, run.source, run.clock, 'us', run.settings.inherit, s.id, s.inputId, run.status, s.cancelled, s.releaseUs, s.deadlineUs, s.replyAtUs,
      ...METRICS.map(field => s[field]), s.queueDepth, s.timeout, s.missed, s.fault].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}
function buildReport(a, b = null, locale = 'en', gate = null) {
  const t = (en, ja) => locale === 'ja' ? ja : en;
  const h = escapeHtml;
  const entries = b ? [a, b] : [a];
  const value = (en, ja) => h(t(en, ja));
  const rows = entries.map((run, i) => {
    const s = summary(run);
    const metadata = [
      [t('Source', '出所'), SOURCES[run.source]], [t('Clock', '時計'), run.clock], [t('Status','状態'), run.status],
      [t('Schema','スキーマ'),run.captureSchema ?? run.schema],
      [t('Software version', 'ソフトウェア版'), run.softwareVersion], [t('Started (UTC)', '開始（UTC）'), run.startedAt],
      [t('Ended (UTC)', '終了（UTC）'), run.endedAt], [t('Sample count', '標本数'), s.count],
      [t('Outcome coverage', '期限判定の取得数'), s.outcomeCount + '/' + s.count],
      [t('Deadline misses', '期限超過'), s.misses + '/' + s.outcomeCount + (s.missRate === null ? '' : ' (' + (s.missRate * 100).toFixed(1) + '%)')],
      [t('Timeouts observed', '観測したタイムアウト'), s.timeouts],
      ...(run.instrumentation ? [[t('Instrumented task','計測タスク'), run.instrumentation.task],
        [t('Event count / dropped','イベント数 / 欠落'), run.instrumentation.eventCount + ' / ' + run.instrumentation.dropped]] : []),
      ...Object.entries(run.environment),
    ];
    return '<section><h2>' + String.fromCharCode(65 + i) + ' · ' + h(run.id) + '</h2><dl>' +
      metadata.map(([key, v]) => '<dt>' + h(key) + '</dt><dd>' + h(v) + '</dd>').join('') +
      '</dl><h3>' + value('Settings', '実験条件') + '</h3><pre>' + h(JSON.stringify(run.settings, null, 2)) +
      '</pre><table><thead><tr><th>' + value('Metric (ms)', '指標（ms）') + '</th><th>n</th><th>' + value('Mean', '平均') +
      '</th><th>p50</th><th>p95</th><th>p99</th><th>' + value('Max', '最大') + '</th></tr></thead><tbody>' +
      METRICS.map(key => {
        const m = s.metrics[key];
        return '<tr><th scope="row">' + h(metricName(key, locale)) + '</th><td>' + m.n + '</td>' +
          ['mean', 'p50', 'p95', 'p99', 'max'].map(field => '<td>' + num(m[field]) + '</td>').join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      (s.missRate === null ? '' : '<p>' + value('Miss rate', '期限超過率') + ' <meter min="0" max="100" value="' +
        (100 * s.missRate) + '">' + (100 * s.missRate) + '%</meter></p>') +
      findingsHtml(diagnose(run).finding, locale) + '</section>';
  });
  const comparison = b ? compareRuns(a,b,'ab') : null;
  const treatment = a.instrumentation?.factor === 'cpu-load' ? value('Matched declared conditions except the CPU budget.', 'CPU負荷予算以外の申告条件が一致。') :
    a.settings.inherit === false && b?.settings.inherit === true ? value('Same declared settings except inheritance.', '申告された条件は優先度継承の有無以外が一致。') :
    value('Matched declared conditions for the selected experiment.', '選択した実験の申告条件が一致。');
  const gateHtml = gate ? '<section><h2>' + value('Quality gate', '性能品質ゲート') + '</h2><p>' + h(gate.decision) + ' · ' + h(gate.exitCode) +
    '</p><p>' + h(gate.baselineId) + ' → ' + h(gate.candidateId) + '</p><ul>' +
    gate.checks.map(check => '<li>' + h(check.name + ' · ' + check.status + ' · n=' + check.candidateSamples) + '</li>').join('') + '</ul></section>' : '';
  const graph = entries.map((run,i) => {
    const s=summary(run);
    return '<div><strong>'+String.fromCharCode(65+i)+'</strong> ' +
      (s.missRate == null ? '—' : '<meter min="0" max="1" value="'+s.missRate+'"></meter> '+(s.missRate*100).toFixed(1)+'%') +
      ' · '+s.misses+'/'+s.outcomeCount+'</div>';
  }).join('');
  return '<!doctype html><html lang="' + (locale === 'ja' ? 'ja' : 'en') + '"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Deadline Lens report</title><style>' +
    'body{font:16px/1.55 system-ui,sans-serif;color:#173247;background:#fff;margin:clamp(1rem,4vw,3rem) auto;max-width:74rem;padding:0 1rem}' +
    'h1,h2,h3{line-height:1.15}section{border-top:2px solid #a8bfcc;margin-top:1.5rem;padding-top:.5rem}' +
    'dl{display:grid;grid-template-columns:minmax(7rem,1fr) minmax(0,2.1fr);gap:.28rem .8rem;max-width:54rem}dt{font-weight:700}dd{margin:0;overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#edf4f7;padding:1rem}table{border-collapse:collapse;width:100%}' +
    'th,td{padding:.3rem;text-align:left;border-bottom:1px solid #cad6df}li{margin-bottom:1rem}meter{width:15rem;max-width:100%}' +
    'meter::-webkit-meter-optimum-value{background:#bb622d}meter::-moz-meter-bar{background:#bb622d}header svg{vertical-align:middle}header{border-bottom:3px solid #173247}figure{margin:1rem 0}figure>div{padding:.2rem 0}figcaption{font-weight:700}' +
    '@page{size:A4;margin:14mm}@media print{body{font-size:10pt;margin:0;padding:0}tr,li,figure{break-inside:avoid}thead{display:table-header-group}h2,h3{break-after:avoid}}</style></head><body>' +
    '<header><h1><svg width="32" height="28" viewBox="0 0 32 28" aria-hidden="true"><path fill="#173247" d="M1 1h30v26H1z"/><path fill="#5ee4db" d="M7 22v-6h4v6zm7 0V12h4v10z"/><path fill="#ffac6c" d="M21 22V6h4v16z"/></svg> Deadline Lens — Real-Time Sports Lab</h1></header><p><strong>' +
    h(entries.map(run => SOURCES[run.source]).filter((s, i, all) => all.indexOf(s) === i).join(' / ')) +
    '</strong></p><figure><figcaption>'+value('Deadline miss rate by condition','条件別の期限超過率')+'</figcaption>'+graph+'</figure>' + rows.join('') + (comparison ? '<section><h2>' + value('Paired comparison', '同一条件の比較') +
    '</h2><p>' + (comparison.comparable ? treatment
      : value('Comparison conditions are incomplete or different.', '比較条件に欠損または差があります。')) +
    '</p>' + (comparison.reasons.length ? '<p>' + h(comparison.reasons.join(', ')) + '</p>' : '') +
    findingsHtml(diagnosePair(a, b), locale) + '</section>' : '') + gateHtml +
    '<section><h2>' + value('Reproduction and limits', '再現方法と制約') + '</h2><p>' +
    value('Preserve the source JSON, replay using the same settings and seed, and compare within one clock domain. Simulation is educational. Imported provenance depends on the supplied data. Nearest-rank p99 at n below 100 equals the largest observation. QEMU does not guarantee physical-target timing.',
      '元JSONを保管し、同じ条件とシードで再実行します。時計をまたいだ時刻差は使いません。模擬は教育用です。インポートの出所は提供データに依存します。最近順位法では100未満のp99が観測最大値になります。QEMUの結果は物理実機の性能を保証しません。') +
    '</p></section><footer>Created by Kato / 果糖</footer></body></html>';
}
function findingsHtml(findings, locale) {
  const ja = locale === 'ja';
  return findings.length ? '<h3>' + (ja ? '診断' : 'Diagnostic findings') + '</h3><ol>' + findings.map(item => {
    const words = doctorText(item.code, locale);
    return '<li><strong>' + escapeHtml(words.title) + '</strong><p>' + escapeHtml(words.interpretation) +
      '</p><p>' + (ja ? '根拠' : 'Observation') + ' · ' + escapeHtml(doctorObservation(item,locale).join(' / ')) + '</p>' +
      (item.sampleIds.length ? '<p>' + (ja ? '対象入力番号' : 'Input ordinals') + ' · ' + escapeHtml(item.sampleIds.join(', ')) + '</p>' : '') + '<p>' +
      (ja ? '次の実験' : 'Next experiment') + ' · ' + escapeHtml(words.next) + '</p></li>';
  }).join('') + '</ol>' : '';
}


return {metricName, escapeHtml, csv, buildReport};
})();
modules["evidence"] = (() => {
const { compareRuns, summary } = modules["metrics"];
const { diagnose, diagnosePair } = modules["doctor"];

function analysisFor({a,b}) {
  return { quantileMethod:'nearest-rank', p99SmallSample:'For n<100, p99 is the largest observed value.',
    a:{ metrics:summary(a),diagnosis:diagnose(a) },
    b:b ? { metrics:summary(b),diagnosis:diagnose(b) } : null,
    comparison:b ? compareRuns(a,b,'ab') : null, crossDiagnosis:b ? diagnosePair(a,b) : [] };
}


return {analysisFor};
})();
modules["quality"] = (() => {
const { summary, comparability } = modules["metrics"];

const POLICY_SCHEMA = 'deadline-lens/quality-policy/v1';
const GATE_CODE = Object.freeze({ pass:0, input:1, fail:2, incompatible:3, insufficient:4, environment:5 });

const TIMING = { ipc:'ipcUs', wake:'wakeUs', elapsed:'elapsedUs', work:'workUs' };
const DEFINITIONS = new Map([
  ...Object.entries(TIMING).flatMap(([key,group]) =>
    ['p50','p95','p99','max'].map(stat => [key+(stat === 'max' ? 'Max' : 'P'+stat.slice(1))+'Us', [group,stat]])),
  ['missRate',['missRate','fraction']],
]);
const QUALITY_METRICS = Object.freeze([...DEFINITIONS.keys()]);
function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function finite(value, min, max) { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max; }
function integer(value, min, max) { return Number.isInteger(value) && finite(value,min,max); }
function unknown(value, keys) { return Object.keys(value).some(key=>!keys.includes(key)); }

function validatePolicy(value) {
  if (!record(value) || value.schema !== POLICY_SCHEMA || unknown(value,['schema','minimumSamples','rules']))
    throw new TypeError('Unrecognized quality policy.');
  const minimumSamples = value.minimumSamples ?? 1;
  if (!integer(minimumSamples,1,10000) || !record(value.rules) || !Object.keys(value.rules).length)
    throw new TypeError('Supply quality rules and a valid minimum sample count.');
  const rules = Object.fromEntries(Object.entries(value.rules).sort(([a],[b])=>a < b ? -1 : a === b ? 0 : 1).map(([name,rule])=>{
    if (!DEFINITIONS.has(name) || !record(rule) || unknown(rule,['max','absoluteTolerance','relativeTolerance','minimumSamples']) ||
        !['max','absoluteTolerance','relativeTolerance'].some(key=>Object.hasOwn(rule,key)))
      throw new TypeError('Invalid quality rule: '+name);
    const max = name === 'missRate' ? 1 : 1e12;
    for (const key of ['max','absoluteTolerance','relativeTolerance']) {
      if (Object.hasOwn(rule,key) && !finite(rule[key],0,key === 'relativeTolerance' ? 100 : max))
        throw new TypeError('Invalid '+key+' for '+name);
    }
    const needed = rule.minimumSamples ?? (name.includes('P99') ? Math.max(minimumSamples,100) : minimumSamples);
    if (!integer(needed,minimumSamples,10000)) throw new TypeError('Invalid minimumSamples for '+name);
    return [name,{ ...Object.fromEntries(['max','absoluteTolerance','relativeTolerance'].filter(k=>Object.hasOwn(rule,k)).map(k=>[k,rule[k]])),
      minimumSamples:needed }];
  }));
  return {schema:POLICY_SCHEMA,minimumSamples,rules};
}

function metric(stats, name) {
  const [group,stat] = DEFINITIONS.get(name);
  return group === 'missRate' ? { n:stats.outcomeCount,value:stats.missRate } :
    { n:stats.metrics[group].n,value:stats.metrics[group][stat] };
}

function qualityGate(baseline, candidate, config) {
  const policy = validatePolicy(config);
  const conditions = comparability(baseline,candidate);
  const base = summary(baseline), current = summary(candidate);
  const counts = [base.count,current.count];
  const checks = Object.entries(policy.rules).map(([name,rule])=>{
    const a=metric(base,name), b=metric(current,name);
    const adequate = conditions.comparable && [base,current].every(s=>s.status==='complete') &&
      a.value != null && b.value != null && a.n===counts[0] && b.n===counts[1] && a.n>=rule.minimumSamples && b.n>=rule.minimumSamples;
    const change = adequate ? b.value-a.value : null;
    const relativeRule = rule.absoluteTolerance != null || rule.relativeTolerance != null;
    const allowed = adequate && relativeRule ? Math.max(rule.absoluteTolerance ?? 0,Math.abs(a.value)*(rule.relativeTolerance??0)) : null;
    const capExceeded = adequate && rule.max != null && b.value > rule.max;
    // A fixed epsilon removes binary-rounding noise at a configured boundary.
    const driftExceeded = allowed != null && change-allowed > Math.max(1,Math.abs(b.value))*Number.EPSILON*8;
    const band = adequate ? allowed ?? 0 : null;
    const trend = band == null ? 'unknown' : change > band+Math.max(1,Math.abs(b.value))*Number.EPSILON*8 ? 'worse'
      : change < -band-Math.max(1,Math.abs(b.value))*Number.EPSILON*8 ? 'improved' : 'within-tolerance';
    return {name,unit:name==='missRate' ? 'fraction':'us',baseline:a.value,candidate:b.value,
      baselineSamples:a.n,candidateSamples:b.n,minimumSamples:rule.minimumSamples,
      p99IsObservedMax:name.includes('P99') && Math.min(a.n,b.n)<100,
      change,tolerance:allowed,max:rule.max??null,capExceeded,driftExceeded,trend,
      status:!conditions.comparable ? 'incompatible' : !adequate ? 'insufficient' : capExceeded||driftExceeded ? 'fail':'pass'};
  });
  const decision=!conditions.comparable ? 'incompatible' : checks.some(c=>c.status==='fail') ? 'fail'
    : checks.some(c=>c.status==='insufficient') ? 'insufficient':'pass';
  return {schema:'deadline-lens/quality-result/v1',decision,exitCode:GATE_CODE[decision],conditions,
    source:candidate.source,baselineId:baseline.id,candidateId:candidate.id,baselineSamples:base.count,candidateSamples:current.count,
    checks, methodology:'Nearest-rank quantiles. Absolute limits are hard caps; relative and absolute tolerances apply to drift only.'};
}
function xml(value) {
  return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
}
function description(item) {
  return item.name+' · baseline '+(item.baseline??'—')+' · candidate '+(item.candidate??'—')+' '+item.unit+
    ' · n='+item.baselineSamples+'/'+item.candidateSamples+' · '+item.trend+' · '+item.status+
    (item.p99IsObservedMax ? ' · nearest-rank p99 equals observed max at n<100' : '');
}
function gateText(result) {
  return ['Quality gate '+result.decision.toUpperCase()+' ('+result.exitCode+') · '+result.source,
    ...result.conditions.reasons, ...result.checks.map(description)].join('\n')+'\n';
}
function gateJUnit(result) {
  const tests = result.checks.map(item=>{
    const body=xml(description(item));
    const outcome=item.status==='fail' ? '<failure message="Performance threshold exceeded">'+body+'</failure>'
      : item.status==='pass' ? '<system-out>'+body+'</system-out>'
      : '<error type="'+item.status+'" message="'+xml(result.conditions.reasons.join(', ')||description(item))+'">'+body+'</error>';
    return '<testcase classname="DeadlineLens.Quality" name="'+xml(item.name)+'">'+outcome+'</testcase>';
  });
  const count = status => result.checks.filter(item=>item.status===status).length;
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="Deadline Lens quality gate" tests="'+tests.length+
    '" failures="'+count('fail')+'" errors="'+(count('incompatible')+count('insufficient'))+'">'+tests.join('')+'</testsuite>\n';
}


return {POLICY_SCHEMA, GATE_CODE, QUALITY_METRICS, validatePolicy, qualityGate, gateText, gateJUnit};
})();
modules["capsule"] = (() => {
const { importRuns } = modules["adapter"];
const { analysisFor } = modules["evidence"];
const { validatePolicy, qualityGate } = modules["quality"];
const { VERSION } = modules["model"];

const CAPSULE_SCHEMA='deadline-lens/experiment-capsule/v1';
const SOURCE_BYTE_LIMIT=5000000;
const utf8 = new TextEncoder();
function stable(value) {
  if (Array.isArray(value)) return '['+value.map(stable).join(',')+']';
  if (value && typeof value==='object') return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
async function sha256Text(value) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 is unavailable here. Use the local Node CLI.');
  const bytes = await globalThis.crypto.subtle.digest('SHA-256',utf8.encode(value));
  return Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');
}
function parseOriginal(originalText) {
  if (typeof originalText!=='string' || utf8.encode(originalText).length>SOURCE_BYTE_LIMIT) throw new TypeError('Invalid capsule original bytes.');
  return importRuns(JSON.parse(originalText.replace(/^\uFEFF/,'')));
}
function budgetEvaluation(pair, policy) {
  if (policy==null) return null;
  const source=pair.b??pair.a;
  // Self comparison exposes hard caps and coverage. Drift is only meaningful with an external baseline.
  return {mode:'hard-caps-and-coverage',result:qualityGate(source,source,policy)};
}
async function makeCapsule(originalText, config=null) {
  const pair=parseOriginal(originalText);
  const policy=config==null ? null : validatePolicy(config);
  const digest=await sha256Text(originalText);
  const meta={
    creatorVersion:VERSION,
    runIds:[pair.a,pair.b].filter(Boolean).map(run=>run.id),
    sources:[pair.a,pair.b].filter(Boolean).map(run=>run.source),
    capture:{
      fields:['environment','softwareVersion','startedAt','endedAt','settings','samples'],
      distribution:'Original input is embedded byte-for-byte as UTF-8.',
    },
    reproduction:'Recompute analysis from embedded raw data. For native timing, repeat on the matched authorized QNX target.',
    constraints:'Observed timing is specific to the source and environment. SHA-256 checks integrity, not authenticity.',
  };
  const analysis=analysisFor(pair);
  const payload={schema:CAPSULE_SCHEMA,originalText,originalSha256:digest,meta,policy,analysis,
    withinCapsuleBudget:budgetEvaluation(pair,policy)};
  return {...payload,manifestSha256:await sha256Text(stable(payload))};
}
async function verifyCapsule(capsule) {
  if (!capsule || typeof capsule!=='object' || Array.isArray(capsule) || capsule.schema!==CAPSULE_SCHEMA ||
      !['meta','policy','analysis','withinCapsuleBudget'].every(key=>Object.hasOwn(capsule,key)) ||
      Object.keys(capsule).sort().join(',')!==['analysis','manifestSha256','meta','originalSha256','originalText','policy','schema','withinCapsuleBudget'].join(',') ||
      ![capsule.originalSha256,capsule.manifestSha256].every(value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)))
    throw new TypeError('Unknown or incomplete experiment capsule.');
  const {manifestSha256,...payload}=capsule;
  if (typeof payload.originalText!=='string' || utf8.encode(payload.originalText).length>SOURCE_BYTE_LIMIT)
    throw new TypeError('Invalid capsule original bytes.');
  if (await sha256Text(payload.originalText)!==payload.originalSha256) throw new Error('Capsule original SHA-256 mismatch.');
  if (await sha256Text(stable(payload))!==manifestSha256) throw new Error('Capsule manifest SHA-256 mismatch.');
  const pair=parseOriginal(payload.originalText);
  const policy=payload.policy===null ? null:validatePolicy(payload.policy);
  const analysis=analysisFor(pair);
  const withinCapsuleBudget=budgetEvaluation(pair,policy);
  if (stable(analysis)!==stable(payload.analysis) || stable(withinCapsuleBudget)!==stable(payload.withinCapsuleBudget))
    throw new Error('Capsule derived results differ from the current analysis.');
  const runs=[pair.a,pair.b].filter(Boolean);
  if (!payload.meta || stable(payload.meta.runIds)!==stable(runs.map(run=>run.id)) ||
      stable(payload.meta.sources)!==stable(runs.map(run=>run.source))) throw new Error('Capsule provenance metadata is inconsistent.');
  return {pair,analysis,policy,withinCapsuleBudget,originalSha256:payload.originalSha256,manifestSha256};
}


return {CAPSULE_SCHEMA, SOURCE_BYTE_LIMIT, sha256Text, makeCapsule, verifyCapsule};
})();
modules["heatmap"] = (() => {
const { preset, simulatePair } = modules["model"];
const { summary } = modules["metrics"];

const HEAT_LOAD = [0,4000,8000,12000];
const HEAT_DEADLINE = [4000,8000,10000,15000];
const HEAT_DESIGN = Object.freeze({periodUs:20000,count:24,seed:42});
function heatmapCell(loadUs, deadlineUs) {
  if (!HEAT_LOAD.includes(loadUs) || !HEAT_DEADLINE.includes(deadlineUs)) throw new RangeError('Cell is outside the bounded grid.');
  const pair = simulatePair({...preset('inversion'), ...HEAT_DESIGN, loadUs, deadlineUs});
  return {loadUs,deadlineUs,source:'educational-simulation',a:summary(pair.a),b:summary(pair.b), pair};
}
function simulateHeatmap() {
  const cells=new Map();
  for (const deadline of HEAT_DEADLINE) for (const load of HEAT_LOAD) {
    cells.set(deadline+':'+load,heatmapCell(load,deadline));
  }
  return cells;
}


return {HEAT_LOAD, HEAT_DEADLINE, HEAT_DESIGN, heatmapCell, simulateHeatmap};
})();
modules["triage"] = (() => {
const { alignInputs, comparability } = modules["metrics"];

function relativeRank(entries, a, b) {
  const minRelease = run => (run?.samples ?? []).reduce((min,row)=>row.releaseUs==null ? min:Math.min(min,row.releaseUs),Infinity);
  const minA=minRelease(a), minB=minRelease(b);
  const time=entry=>Math.min(entry.a?.releaseUs==null ? Infinity:entry.a.releaseUs-minA,
    entry.b?.releaseUs==null ? Infinity:entry.b.releaseUs-minB);
  return entries.map((entry,index)=>({entry,index,time:time(entry)})).sort((x,y)=>x.time-y.time||x.index-y.index).map(x=>x.entry);
}
function pick(entries, project) {
  let hit=null;
  for (const entry of entries) {
    const choice=project(entry);
    if (choice && (hit===null || choice.value>hit.value)) hit={id:entry.id,...choice};
  }
  return hit;
}
const maxOf = (entry,measure) => {
  const a=measure(entry.a), b=measure(entry.b);
  return a==null && b==null ? null : b==null || a!=null && a>=b ? {value:a,arm:'A'}:{value:b,arm:'B'};
};
function overrun(row) {
  return row?.missed && row.replyAtUs!=null && row.deadlineUs!=null && row.replyAtUs>row.deadlineUs ? row.replyAtUs-row.deadlineUs : null;
}
function pickSamples(a,b) {
  const entries=relativeRank(alignInputs(a,b),a,b);
  const first=entries.find(e=>e.a?.missed===true||e.b?.missed===true);
  const shared=entries.find(e=>e.a?.missed===true&&e.b?.missed===true);
  const missing=entries.find(e=>[e.a,...(b ? [e.b]:[])].some(row=>
    !row || [row.missed,row.wakeUs,row.ipcUs,row.elapsedUs,row.releaseUs].some(value=>value==null)));
  const canCompare=Boolean(b && comparability(a,b,'ab').comparable);
  const delta=(entry,direction) => {
    if (entry.a?.ipcUs==null || entry.b?.ipcUs==null) return null;
    const value=direction*(entry.b.ipcUs-entry.a.ipcUs);
    return value>0 ? {value,arm:'A/B'}:null;
  };
  return {
    firstMiss:first ? {id:first.id,arm:first.a?.missed ? 'A':'B'}:null,
    maxOverrun:pick(entries,e=>maxOf(e,overrun)),
    maxIPC:pick(entries,e=>maxOf(e,row=>row?.ipcUs)),
    maxWake:pick(entries,e=>maxOf(e,row=>row?.wakeUs)),
    improved:canCompare ? pick(entries,e=>delta(e,-1)):null,
    worsened:canCompare ? pick(entries,e=>delta(e,1)):null,
    sharedMiss:shared ? {id:shared.id,arm:'A/B'}:null,
    missing:missing ? {id:missing.id}:null,
  };
}


return {pickSamples};
})();
modules["exhibit"] = (() => {
const LEVELS = {
  beginner: { window: 310, perfect: 120, interval: 1800 },
  standard: { window: 245, perfect: 90, interval: 1500 },
  advanced: { window: 165, perfect: 65, interval: 1250 },
};
const BROWSER_SCORER = 'browser-v1';
const DIFFICULTIES = Object.keys(LEVELS);
function exhibitConfig(input) {
  if (!input || ![30, 60].includes(input.seconds) || !['solo', 'relay', 'practice'].includes(input.mode) ||
      !Object.hasOwn(LEVELS, input.level) || !Number.isInteger(input.resultsSeconds) ||
      input.resultsSeconds < 3 || input.resultsSeconds > 30) throw new RangeError('Invalid exhibition setup.');
  return { seconds: input.seconds, mode: input.mode, level: input.level, resultsSeconds: input.resultsSeconds };
}
function makeGame(input, now) {
  const config = exhibitConfig(input);
  const level = LEVELS[config.level];
  const cues = [];
  for (let time = 1350; time < config.seconds * 1000 - 600; time += level.interval) {
    cues.push({ time, player: config.mode === 'relay' ? 1 + cues.length % 2 : 1, grade: null });
  }
  return { config, cues, start: now + 3000, finish: now + 3000 + config.seconds * 1000,
    phase: 'countdown', score: 0, combo: 0, bestCombo: 0, players: [0, 0], cursor: 0, completedAt: null };
}
function tickGame(game, now) {
  if (now < game.start) return game.phase;
  if (game.phase === 'countdown') game.phase = 'playing';
  const deadline = LEVELS[game.config.level].window;
  while (game.cursor < game.cues.length && now - game.start > game.cues[game.cursor].time + deadline) {
    if (game.cues[game.cursor].grade === null) {
      game.cues[game.cursor].grade = 'miss';
      game.combo = 0;
    }
    game.cursor++;
  }
  if (game.phase === 'playing' && now >= game.finish) {
    game.phase = 'finish';
    game.completedAt = now;
  }
  return game.phase;
}
function hitGame(game, now, player) {
  if (tickGame(game, now) !== 'playing') return { grade: 'ignored' };
  const cue = game.cues[game.cursor], level = LEVELS[game.config.level];
  if (!cue || cue.grade !== null || cue.player !== player) return { grade: 'ignored' };
  const error = now - game.start - cue.time;
  if (Math.abs(error) > level.window) return { grade: 'ignored' };
  cue.grade = Math.abs(error) <= level.perfect ? 'perfect' : 'good';
  game.combo++;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  const points = (cue.grade === 'perfect' ? 100 : 65) + Math.min(game.combo - 1, 10) * 5;
  game.score += points;
  game.players[player - 1] += points;
  return { grade: cue.grade, errorMs: error, points };
}
function resultFor(game) {
  if (game.phase !== 'finish') throw new TypeError('Complete the game before recording a result.');
  const success = game.cues.filter(cue => ['perfect', 'good'].includes(cue.grade)).length;
  const accuracy = success / Math.max(game.cues.length, 1);
  const rank = accuracy >= .95 ? 'S' : accuracy >= .8 ? 'A' : accuracy >= .6 ? 'B' : accuracy >= .4 ? 'C' : 'D';
  const winner = game.config.mode !== 'relay' ? 1 : game.players[0] === game.players[1] ? 0 : game.players[0] > game.players[1] ? 1 : 2;
  return { score:game.score, scoreMethod:BROWSER_SCORER, rank, success, cues: game.cues.length, bestCombo: game.bestCombo, winner, config: game.config };
}
const localDay = (date = new Date()) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
function recordScore(list, result, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(result.score) || result.score < 0) throw new TypeError('Invalid score.');
  const config = exhibitConfig(result.config);
  if (config.mode==='practice') return Array.isArray(list) ? list.slice() : [];
  const previous = Array.isArray(list) ? list.filter(row => row && row.day === day &&
    Number.isInteger(row.player) && row.player > 0 && row.player < 100000000 &&
    Number.isInteger(row.score) && row.score >= 0 && row.score <= 10000 &&
    ['S','A','B','C','D'].includes(row.rank)).slice(-99) : [];
  return [...previous, { day, player: 1 + Math.max(0, ...previous.map(row => row.player)), score: result.score,
    rank: result.rank, scoreMethod:result.scoreMethod ?? BROWSER_SCORER, seconds: config.seconds, level: config.level, mode: config.mode }];
}
function leaderBoard(list, config, day, scoreMethod = BROWSER_SCORER) {
  return (Array.isArray(list) ? list : []).filter(row => row && row.day === day &&
    (row.scoreMethod ?? BROWSER_SCORER) === scoreMethod && row.seconds === config.seconds && row.level === config.level && row.mode === config.mode &&
    Number.isInteger(row.score) && Number.isInteger(row.player) && ['S','A','B','C','D'].includes(row.rank))
    .sort((a, b) => b.score - a.score || a.player - b.player).slice(0, 10);
}


return {BROWSER_SCORER, DIFFICULTIES, exhibitConfig, makeGame, tickGame, hitGame, resultFor, localDay, recordScore, leaderBoard};
})();
modules["controller"] = (() => {
const GESTURE = Object.freeze({
  restSamples: 35, restGyro: 25, gravityMin: .85, gravityMax: 1.15, alpha: .45,
  riseG: .14, riseGyro: 62, releaseG: .075, releaseGyro: 38, restCooldownMs: 620, riseSamples: 2,
});
class MotionGate {
  constructor() { this.reset(); }
  reset() { this.count = 0; this.gravity = 1; this.filtered = 0; this.filteredGyro = 0;
    this.armed = true; this.last = null; this.lastHit = -Infinity; this.candidates = 0; }
  push(sample) {
    if (!sample || typeof sample.connected !== 'boolean') throw new TypeError('Require controller connection flag.');
    if (!sample.connected) { this.reset(); return { state: 'disconnected', hit: false }; }
    const { tMs, ax, ay, az, gx, gy, gz } = sample;
    if (!Number.isInteger(tMs) || tMs < 0 || (this.last !== null && tMs <= this.last) ||
        ![ax, ay, az].every(x => Number.isFinite(x) && Math.abs(x) <= 16) ||
        ![gx, gy, gz].every(x => Number.isFinite(x) && Math.abs(x) <= 2000)) throw new RangeError('Invalid sensor sample.');
    const c = GESTURE, g = Math.hypot(ax, ay, az), spin = Math.hypot(gx, gy, gz);
    this.last = tMs;
    if (this.count < c.restSamples) {
      if (g < c.gravityMin || g > c.gravityMax || spin > c.restGyro) { this.count = 0; this.gravity = 1; }
      else this.gravity += (g - this.gravity) / ++this.count;
      return { state: this.count >= c.restSamples ? 'ready' : 'calibrating', hit: false };
    }
    this.filtered += c.alpha * (Math.abs(g - this.gravity) - this.filtered);
    this.filteredGyro += c.alpha * (spin - this.filteredGyro);
    if (!this.armed) {
      if (tMs - this.lastHit >= c.restCooldownMs && this.filtered <= c.releaseG && this.filteredGyro <= c.releaseGyro) this.armed = true;
      return { state: this.armed ? 'ready' : 'cooldown', hit: false };
    }
    const near = this.filtered >= c.riseG && this.filteredGyro >= c.riseGyro;
    this.candidates = near ? this.candidates + 1 : 0;
    if (this.candidates < c.riseSamples) return { state: 'ready', hit: false };
    this.armed = false; this.lastHit = tMs; this.candidates = 0;
    return { state: 'ready', hit: true };
  }
}
function mapInput(record) {
  if (!record || !['keyboard','touch','hid','sensor-simulation'].includes(record.source) ||
      ![1,2].includes(record.player) || !Number.isFinite(record.at) || record.at < 0 ||
      record.clock !== 'host-monotonic') throw new RangeError('Invalid controller event.');
  return { kind:'press', action:record.player === 1 ? 'A' : 'L', source:record.source,
    player:record.player, at:record.at, clock:record.clock };
}


return {GESTURE, MotionGate, mapInput};
})();
modules["recovery"] = (() => {
const RECOVERY_SEQUENCE = ['healthy-reply','send-timeout','child-exited','replacement-ready','reply-resumed'];
const RECOVERY_SEQUENCE_V2 = ['healthy-reply','stall-entered','send-timeout','fault-detected','child-exited',
  'replacement-forked','replacement-ready','reply-resumed'];
function recoverySummary(events) {
  if (!Array.isArray(events) || events.length > RECOVERY_SEQUENCE_V2.length) throw new TypeError('Invalid recovery trace.');
  const sequence = events[1]?.kind === 'stall-entered' ? RECOVERY_SEQUENCE_V2 : RECOVERY_SEQUENCE;
  let prior = -1;
  for (const [i,event] of events.entries()) {
    if (!event || event.kind !== sequence[i] || !Number.isSafeInteger(event.atUs) ||
        event.atUs < 0 || event.atUs < prior || event.atUs > 5000000) throw new RangeError('Invalid recovery transition or clock.');
    prior = event.atUs;
  }
  const complete = events.length === sequence.length;
  if (sequence === RECOVERY_SEQUENCE_V2) {
    const times = Object.fromEntries(events.map(event=>[event.kind,event.atUs]));
    const interval = (a,b) => times[a] == null || times[b] == null ? null : times[b] - times[a];
    return { complete, last:events.at(-1)?.kind ?? null, stallToTimeoutUs: interval('stall-entered','send-timeout'),
      timeoutToDetectionUs: interval('send-timeout','fault-detected'),
      observedHealthyToTimeoutUs:interval('healthy-reply','send-timeout'),
      reconnectUs:complete ? interval('replacement-forked','replacement-ready') : null,
      recoveryUs:complete ? interval('send-timeout','reply-resumed') : null };
  }
  return { complete, last:events.at(-1)?.kind ?? null,
    observedHealthyToTimeoutUs:events.length>1 ? events[1].atUs-events[0].atUs:null,
    reconnectUs:complete ? events[3].atUs-events[2].atUs:null,
    recoveryUs:complete ? events[4].atUs-events[1].atUs:null };
}
function recoveryModel() {
  const events = RECOVERY_SEQUENCE.map((kind,i)=>({kind,atUs:[1000,101000,111000,141000,143000][i]}));
  return {source:'educational-simulation',clock:'simulated-monotonic',events,summary:recoverySummary(events)};
}

return {RECOVERY_SEQUENCE, RECOVERY_SEQUENCE_V2, recoverySummary, recoveryModel};
})();
modules["live"] = (() => {
function connectNative(onStatus) {
  let available = false;
  let operation;
  let cancelled = false;
  let state;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function request(path, body) {
    const response = await fetch(new URL(`./api/${path}`, location.href), {
      ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404 && path === 'status') return null;
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error ?? 'Local QNX service error.');
    return result;
  }
  async function status() {
    const next = await request('status');
    if (next?.type !== 'status') return;
    available = true;
    state = next;
    onStatus(next);
    return next;
  }
  const detected = ['http:', 'https:'].includes(location.protocol) ? status().then(found => {
      if (!found) return;
      setInterval(() => void status().catch(() => {
        state = { status: 'disconnected' }; onStatus(state);
      }), 1500);
      return found;
    }).catch(() => undefined) : Promise.resolve(undefined);
  return {
    detected,
    get available() { return available; },
    get state() { return state; },
    reconnect: () => request('reconnect', {}),
    recover: () => request('recovery', {}),
    async cancel() {
      cancelled = true;
      if (operation) await request('compare/cancel', { operationId: operation });
    },
    async compare(settings, replay = {}) {
      cancelled = false;
      const pending = await request('compare', { settings, ...replay });
      operation = pending.operationId;
      try {
        if (cancelled) await request('compare/cancel', { operationId: operation });
        const limit = performance.now() + (replay.events ? 135_000 : 115_000);
        while (performance.now() < limit && !cancelled) {
          const result = await request('result?operation=' + encodeURIComponent(operation));
          if (result) { await status(); return result; }
          const next = await status();
          if (!next || next.status === 'disconnected') throw new Error(next?.error || 'QNX disconnected during the comparison.');
          await wait(240);
        }
        if (cancelled) return null;
        await request('compare/cancel', { operationId: operation });
        throw new Error('QNX comparison timed out and was cancelled.');
      } finally { operation = undefined; }
    },
  };
}

return {connectNative};
})();
modules["extras-ui"] = (() => {
const { simulatePair } = modules["model"];
const { summary } = modules["metrics"];
const { mapInput } = modules["controller"];
const { DIFFICULTIES, makeGame, tickGame, hitGame, resultFor, localDay, recordScore, leaderBoard } = modules["exhibit"];

const sceneRobot = '<svg viewBox="0 0 920 410" aria-hidden="true"><defs><pattern id="robotGrid" width="38" height="38" patternUnits="userSpaceOnUse"><path class="gridline" d="M 38 0 H0 V38" fill="none"/></pattern></defs><path fill="url(#robotGrid)" d="M0 0h920v410H0z"/><path fill="#1c344d" d="M100 320h720v33H100z"/><path fill="#1f4c62" d="M455 318h150l-16-40H470z"/><g class="robot" stroke-linecap="round"><path d="M520 280 405 154l-125 46" fill="none" stroke="#23829c" stroke-width="43"/><path d="M520 280 405 154l-125 46" fill="none" stroke="#75e8f4" stroke-width="8"/><circle cx="405" cy="154" r="24" fill="#172d48" stroke="#89eef8" stroke-width="6"/><path d="M278 199v29m-18 13 18-14 18 14" fill="none" stroke="#f6a86f" stroke-width="9"/></g><path fill="#e88752" d="M235 276h70v44h-70z"/><circle class="status-lamp" cx="740" cy="257" r="13" fill="#71ead5"/><path d="M740 270v50" stroke="#a2bdce" stroke-width="6"/></svg>';
const sceneConveyor = '<svg viewBox="0 0 920 410" aria-hidden="true"><path fill="#142a42" d="M0 294h920v116H0z"/><path d="M108 300h658l60-88H169Z" fill="#284660" stroke="#65a7c1" stroke-width="4"/><path d="M166 223h650M158 237h649M149 251h648M140 265h648M131 279h647" stroke="#142a42" stroke-width="3"/><path d="M169 275v-150h120v110m390 21v-91h115v52" fill="none" stroke="#6089a6" stroke-width="9"/><circle class="status-lamp" cx="229" cy="125" r="10" fill="#71ead5"/><path class="parcel" fill="#ef945d" stroke="#ffcb91" stroke-width="4" d="M216 268v-55l64-18 37 22v51l-57 19z"/><path d="m719 215 38-50 49 37" fill="none" stroke="#7cedfa" stroke-width="5"/><path d="M147 302v42m564-42v42m73-66v37" stroke="#6089a6" stroke-width="9"/></svg>';
const sceneTrack = '<svg viewBox="0 0 920 360" aria-hidden="true"><defs><linearGradient id="trackSky" x2="0" y2="1"><stop stop-color="#18283f"/><stop offset="1" stop-color="#0c1126"/></linearGradient><pattern id="trackSeats" width="25" height="14" patternUnits="userSpaceOnUse"><rect x="3" y="7" width="12" height="3" rx="1" fill="#54718c"/></pattern></defs><path fill="url(#trackSky)" d="M0 0h920v360H0z"/><path fill="url(#trackSeats)" d="M0 105 314 157h270l336-47v102H0z"/><path fill="#2b405d" d="M0 347 340 192h240l340 155v13H0z"/><path d="M0 348 340 192m-60 168 122-168m235 168L515 192m402 157L580 192" stroke="#7ba3bc" stroke-width="3"/><path d="M143 282h625" stroke="#1eeee5" stroke-width="5" stroke-dasharray="9 9"/><path d="M0 315h920" stroke="#fff" stroke-width="4" stroke-dasharray="20 16" opacity=".45"/><g class="runner r1" transform="translate(360 224)" stroke-linecap="round" stroke="#9bfff6" stroke-width="10"><path d="m0 0-7 43 32 33m-32-33-31 39M-6 13l-27 25m28-23 24 10 17-17" fill="none"/><circle cy="-18" r="12" fill="#114d65" stroke-width="4"/></g><g class="runner r2" transform="translate(559 224)" stroke-linecap="round" stroke="#ffc491" stroke-width="10"><path d="m0 0-7 43 29 35m-29-35-31 36m34-64-27 20m29-22 24 17 12-17" fill="none"/><circle cy="-18" r="12" fill="#80584b" stroke-width="4"/></g><circle class="baton" cx="396" cy="228" r="7" fill="#fff4a8"/></svg>';

function mountTwins(root, t, current, preset) {
  root.innerHTML = '<section class="panel"><div class="section-top"><div><h2 id="twinHeading"></h2><p id="twinIntro"></p></div><span class="badge simulation">SIMULATION</span></div><div class="actions"><button class="outline" id="robotType" type="button"></button><button class="outline" id="conveyorType" type="button"></button><label><span id="twinCondition"></span><select id="twinCase"><option value="a">A</option><option value="b">B</option></select></label><label><span id="twinSampleLabel"></span><input id="twinSample" type="number" min="1" value="1"></label><button id="twinPlay" type="button"></button></div><div id="twinScene" class="scene"></div><ol id="twinSteps" class="steps"></ol><p id="twinState" aria-live="polite"></p></section>';
  const $ = id => root.querySelector('#' + id);
  const lessonLinks = document.createElement('div');
  lessonLinks.className = 'actions spaced';
  lessonLinks.innerHTML = '<a class="outline" href="./docs/codelab-en.html">English Codelab</a><a class="outline" href="./docs/codelab-ja.html" hreflang="ja">日本語Codelab</a>';
  $('twinIntro').after(lessonLinks);
  let type = 'robot', frame = 0, start = null, elapsed = 0;
  const example = simulatePair(preset('inversion'));
  const ms = value => value === null ? '—' : (value / 1000).toFixed(3) + ' ms';
  const get = () => {
    const pair = current(), condition = $('twinCase').value;
    const model = pair?.[condition] ?? example[condition];
    const index = Math.min(model.samples.length - 1, Math.max(0, Math.trunc($('twinSample').valueAsNumber || 1) - 1));
    return { row: model.samples[index], count: model.samples.length, source: model.source };
  };
  function halt() {
    cancelAnimationFrame(frame);
    frame = 0; start = null; elapsed = 0;
  }
  function draw() {
    const selected = get(), row = selected.row;
    const source = selected.source === 'live-qnx' ? 'LIVE QNX' : selected.source === 'recorded-qnx' ? 'RECORDED QNX'
      : selected.source === 'imported-qnx' ? 'IMPORTED DATA' : '';
    root.querySelector('.badge').textContent = 'SIMULATION' + (source ? ' · ' + source : '');
    $('twinSample').max = selected.count;
    if (!row) { $('twinSteps').replaceChildren(); $('twinState').textContent = t('No sample data', '標本なし'); return; }
    const delta = x => x == null ? null : x - row.releaseUs;
    const horizon = Math.max(delta(row.deadlineUs), row.elapsedUs ?? 0, 1);
    const time = elapsed * horizon;
    const late = row.missed && time >= delta(row.deadlineUs);
    const scene = $('twinScene');
    scene.classList.toggle('stop', late);
    const reply = row.elapsedUs;
    const motion = reply == null || row.missed && type === 'robot' ? 0 : Math.max(0, Math.min(1, (elapsed - .78 * reply / horizon) * 4.6));
    scene.style.setProperty('--pose', 36 * motion);
    scene.style.setProperty('--travel', 420 * motion);
    const steps = [[t('Sensor trigger (illustration)','センサー入力（図解）'),0], [t('Issue command','指令発行'), delta(row.sendAtUs)],
      [t('Wake / dispatch','起床・処理待ち'), delta(row.wakeAtUs)],
      [t('Service starts','処理開始'), delta(row.receiveAtUs)], [t('Reply','処理完了・応答'), row.elapsedUs], [t('Deadline','期限'), delta(row.deadlineUs)]];
    for (const [index, [name, value]] of steps.entries()) {
      let item = $('twinSteps').children[index];
      if (!item) { item = document.createElement('li'); $('twinSteps').append(item); }
      const label = name + ' · ' + ms(value);
      if (item.textContent !== label) item.textContent = label;
      item.classList.toggle('current', value !== null && elapsed > 0 && value <= time);
    }
    const status = late ? type === 'robot' ? t('Deadline missed · illustrative stop', '期限超過 · 停止の図解') :
      t('Deadline missed · illustrative sorting delay', '期限超過 · 仕分け遅れの図解')
      : elapsed >= 1 ? t('Reply within the deadline', '期限内に応答') : t('Command sequence · time expanded for teaching', '指令の流れ · 教材用に時間を拡大');
    if ($('twinState').textContent !== status) $('twinState').textContent = status;
  }
  function setScene() {
    $('twinScene').innerHTML = type === 'robot' ? sceneRobot : sceneConveyor;
    $('robotType').setAttribute('aria-pressed', String(type === 'robot'));
    $('conveyorType').setAttribute('aria-pressed', String(type === 'conveyor'));
    draw();
  }
  function animate(now) {
    start ??= now;
    elapsed = Math.min((now - start) / 4700, 1);
    draw();
    frame = elapsed < 1 ? requestAnimationFrame(animate) : 0;
  }
  $('twinPlay').onclick = () => { halt(); frame = requestAnimationFrame(animate); };
  $('twinCase').onchange = $('twinSample').onchange = () => { halt(); draw(); };
  $('robotType').onclick = () => { halt(); type = 'robot'; setScene(); };
  $('conveyorType').onclick = () => { halt(); type = 'conveyor'; setScene(); };
  function translate() {
    $('twinHeading').textContent = t('Industrial Digital Twin','ロボット・搬送システム');
    $('twinIntro').textContent = t('This educational simulation animates the selected lab timing. Compare the same input in A and B. The animation illustrates a machine response.', 'ラボで選んだタイミングを使った教育用シミュレーションです。AとBで同じ入力を見比べ、機械の応答を図解します。');
    $('robotType').textContent = t('Robot arm','ロボットアーム');
    $('conveyorType').textContent = t('Conveyor','搬送ライン');
    $('twinCondition').textContent = t('Condition','条件');
    $('twinSampleLabel').textContent = t('Sample','標本');
    $('twinPlay').textContent = t('Play command','指令を再生');
    draw();
  }
  setScene(); translate();
  return { translate, refresh() { halt(); draw(); } };
}

function mountExhibit(root, t, goLab, goDemo) {
  root.innerHTML = '<section class="panel"><div class="section-top"><div><h2 id="exTitle"></h2><p id="exIntro"></p></div><span class="badge simulation">HOST-SIDE TEST · BROWSER SCORING</span></div><div class="fields"><label><span id="exMode"></span><select id="exModeInput"><option value="solo">Solo</option><option value="relay">2-player relay</option><option value="practice">Practice</option></select></label><label><span id="exDuration"></span><select id="exSeconds"><option>30</option><option>60</option></select></label><label><span id="exDifficulty"></span><select id="exLevel"></select></label><label><span id="exResultPeriod"></span><input id="exResults" type="number" min="3" max="30" value="12"></label><label><span id="exReduced"></span><select id="exMotion"><option value="normal">Normal</option><option value="reduced">Low motion</option></select></label><label><span id="exVolumeLabel"></span><input id="exVolume" type="range" min="0" max="100" value="0"></label></div><div class="scene exhibit-track" id="exScene"></div><div class="game-hud"><div><span id="exClockLabel"></span><strong id="exClock">30</strong></div><div><span id="exScoreLabel"></span><strong id="exScore">0</strong></div><div><span id="exComboLabel"></span><strong id="exCombo">0</strong></div><div><span id="exBestLabel"></span><strong id="exBest">0</strong></div></div><p id="exStatus" aria-live="polite"></p><div class="pads"><button id="exP1" type="button">P1 · A</button><button id="exP2" type="button">P2 · L</button></div><div class="actions spaced"><button id="exStart" type="button"></button><button id="exPause" type="button" class="outline"></button><button id="exFull" type="button" class="outline"></button><button id="exDemo" type="button" class="outline"></button><button id="exLab" type="button" class="outline"></button></div><h3 id="exRanking"></h3><ol id="exBoard" class="score-list"></ol><button id="exClear" class="outline" type="button"></button></section>';
  const $ = id => root.querySelector('#' + id);
  $('exScene').innerHTML = sceneTrack;
  const levelLabels = [['Beginner','初級'], ['Standard','中級'], ['Advanced','上級']];
  for (const id of DIFFICULTIES) { const option = document.createElement('option'); option.value = id; $('exLevel').append(option); }
  const storageKey = 'deadline-lens:r3:exhibit';
  const keys = new Set();
  let audio = null;
  function tone(hz, duration = .12) {
    const volume = $('exVolume').valueAsNumber / 100;
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!volume || !Audio) return;
    try {
      audio ??= new Audio();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const osc = audio.createOscillator(), amp = audio.createGain(), now = audio.currentTime;
      osc.frequency.value = hz;
      amp.gain.setValueAtTime(.001, now);
      amp.gain.linearRampToValueAtTime(.08 * volume, now + .018);
      amp.gain.exponentialRampToValueAtTime(.001, now + duration);
      osc.connect(amp).connect(audio.destination); osc.start(now); osc.stop(now + duration);
    } catch { /* Sound is optional. */ }
  }
  let scores = [], game = null, frame = 0, feedback = '', until = 0, sessionBest = 0, lastCue = null;
  let clearUntil = 0, storageFailed = false, phase = 'ready', pauseAt = null, lastCount = 0;
  try { const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); if (Array.isArray(saved)) scores = saved.slice(-100); } catch {}
  const config = () => ({ seconds: Number($('exSeconds').value), mode: $('exModeInput').value,
    level: $('exLevel').value, resultsSeconds: Math.min(30, Math.max(3, Math.trunc($('exResults').valueAsNumber || 12))) });
  function put(id, content) { if ($(id).textContent !== String(content)) $(id).textContent = content; }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(scores)); storageFailed = false; }
    catch { storageFailed = true; }
  }
  function leaderboard() {
    const board = leaderBoard(scores, config(), localDay());
    $('exBoard').replaceChildren(...board.map(row => {
      const item = document.createElement('li');
      item.textContent = '#' + String(row.player).padStart(2, '0') + ' · ' + row.score + ' · ' + row.rank;
      return item;
    }));
  }
  function update(now) {
    frame = 0;
    if (!game || pauseAt !== null) return;
    const tick = tickGame(game, now);
    if (tick === 'finish' && phase !== 'finish') {
      const result = resultFor(game);
      phase = 'finish';
      tone(520,.23);
      if (result.config.mode!=='practice') sessionBest = Math.max(sessionBest,result.score);
      if (result.config.mode!=='practice') { scores = recordScore(scores, result, localDay()); save(); }
      leaderboard();
    }
    const remaining = Math.max(0, Math.ceil((game.finish - Math.max(now, game.start)) / 1000));
    const count = tick === 'countdown' ? Math.max(1, Math.ceil((game.start - now) / 1000)) : 0;
    if (count !== lastCount && count > 0) tone(400 + (3-count)*100);
    if (!count && lastCount) tone(820,.2);
    lastCount = count;
    put('exClock', count || remaining);
    put('exScore', game.score); put('exCombo', game.combo); put('exBest', sessionBest);
    const cue = game.cues[game.cursor];
    const target = tick === 'playing' && cue?.grade === null && Math.abs(now - game.start - cue.time) <= 150 ? cue.player : 0;
    for (const player of [1, 2]) $('exP' + player).classList.toggle('cue', target === player);
    $('exScene').classList.toggle('running', tick === 'playing');
    $('exScene').classList.toggle('baton-two', cue?.player === 2);
    $('exScene').classList.toggle('final-ten', tick === 'playing' && remaining <= 10);
    if (tick === 'finish') {
      const r = resultFor(game);
      put('exStatus', 'FINISH · ' + r.rank + ' · ' + r.success + '/' + r.cues + ' · ' +
        (r.winner ? 'MVP P' + r.winner : t('Tie','同点')) + (storageFailed ? t(' · Storage unavailable',' · 保存不可') : ''));
      if (now - game.completedAt >= 1000 * game.config.resultsSeconds) { reset(); return; }
    } else if (tick === 'countdown') put('exStatus', t('Get ready','スタート準備'));
    else if (now - game.start < 730) put('exStatus', 'GO!');
    else if (now < until) put('exStatus', feedback);
    else if (target) put('exStatus', 'P' + target + ' · ' + t('Baton zone','受け渡しゾーン'));
    else if (target !== lastCue || now - game.start < 1300 || !['P1','P2'].includes($('exStatus').textContent.slice(0, 2))) {
      put('exStatus', t('Watch for the highlighted pad','光るパッドに合わせて入力'));
    }
    lastCue = target;
    frame = requestAnimationFrame(update);
  }
  function reset() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; phase = 'ready'; game = null; until = 0; lastCue = null; pauseAt = null; lastCount = 0;
    $('exPause').disabled = true;
    put('exPause', t('Pause','一時停止'));
    $('exScene').classList.remove('running','baton-two','final-ten');
    for (const player of [1, 2]) $('exP' + player).classList.remove('cue');
    put('exClock', config().seconds); put('exScore', 0); put('exCombo', 0);
    put('exStatus', t('Read the controls, then press Start.','操作を確認して START を押してください。'));
    put('exStart', t('Start','スタート'));
  }
  const start = () => {
    reset(); game = makeGame(config(), performance.now()); phase = 'countdown';
    $('exPause').disabled = false;
    put('exStart', t('Restart','リスタート')); tone(320); frame = requestAnimationFrame(update);
  };
  const input = (player, source) => {
    if (!game || phase === 'finish' || root.hidden || pauseAt !== null) return;
    const action = mapInput({ player, source, at: performance.now(), clock: 'host-monotonic' });
    const now = action.at, hit = hitGame(game, now, action.player);
    if (hit.grade === 'ignored') return;
    feedback = 'P' + player + ' · ' + hit.grade.toUpperCase() + ' · +' + hit.points;
    until = now + 600;
    tone(hit.grade === 'perfect' ? 900 : 620);
  };
  $('exStart').onclick = start;
  $('exPause').onclick = () => {
    if (!game || phase === 'finish') return;
    if (pauseAt === null) {
      pauseAt = performance.now(); cancelAnimationFrame(frame); frame = 0;
      $('exScene').classList.remove('running');
      put('exStatus', t('Paused','一時停止中')); put('exPause', t('Resume','再開'));
    } else {
      const held = performance.now() - pauseAt;
      game.start += held; game.finish += held; until += held;
      pauseAt = null; put('exPause', t('Pause','一時停止'));
      frame = requestAnimationFrame(update);
    }
  };
  $('exP1').onclick = () => input(1, 'touch'); $('exP2').onclick = () => input(2, 'touch');
  const relayKey = event => event.code === 'KeyA' || event.key?.toLowerCase() === 'a' ? 'a'
    : event.code === 'KeyL' || event.key?.toLowerCase() === 'l' ? 'l' : null;
  document.addEventListener('keydown', event => {
    const key = relayKey(event);
    if (!key || event.repeat || keys.has(key) || root.hidden || event.target.closest?.('input, select, textarea')) return;
    keys.add(key); input(key === 'a' ? 1 : 2, 'keyboard');
  });
  document.addEventListener('keyup', event => keys.delete(relayKey(event)));
  addEventListener('blur', () => keys.clear());
  $('exDemo').onclick = () => { reset(); goDemo(); };
  $('exLab').onclick = () => { reset(); goLab(); };
  $('exFull').onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await root.requestFullscreen(); }
    catch { put('exStatus', t('Full screen unavailable.','全画面表示を利用できません。')); }
  };
  for (const id of ['exSeconds','exModeInput','exLevel','exResults']) $(id).onchange = () => { reset(); leaderboard(); };
  $('exMotion').onchange = () => $('exScene').classList.toggle('reduced', $('exMotion').value === 'reduced');
  $('exClear').onclick = () => {
    const now = performance.now();
    if (now > clearUntil || clearUntil === 0) {
      clearUntil = now + 5000; put('exClear', t('Click again within 5 s to clear today','5秒以内にもう一度押すと今日の記録を消去'));
      setTimeout(() => { if (performance.now() >= clearUntil) put('exClear', t('Clear today’s scores','今日の記録を消去')); }, 5100);
      return;
    }
    clearUntil = 0; scores = scores.filter(row => row?.day !== localDay()); save(); leaderboard();
    put('exClear', t('Clear today’s scores','今日の記録を消去'));
  };
  function translate() {
    for (const [id, en, ja] of [
      ['exTitle','Exhibition relay','展示リレー'], ['exIntro','Tap the highlighted pad, or use A / L. A 3-second countdown starts after you press Start.','パッドが光ったらタップするか、A / L を押します。スタートを押すと3秒のカウントダウンが始まります。'],
      ['exMode','Mode','モード'], ['exDuration','Round length (s)','ラウンド時間 (秒)'], ['exDifficulty','Difficulty','難易度'],
      ['exResultPeriod','Results hold (s)','結果表示 (秒)'], ['exVolumeLabel','Sound volume (0 = mute)','効果音 (0でミュート)'], ['exReduced','Effects','演出'], ['exClockLabel','Time (s)','時間 (秒)'],
      ['exScoreLabel','Score','スコア'], ['exComboLabel','Combo','コンボ'], ['exBestLabel','Session best','セッションベスト'],
      ['exFull','Full screen','全画面'], ['exDemo','Judge demo','審査員デモ'], ['exLab','Lab','実験ラボ'],
      ['exRanking','Today’s rankings','今日のランキング'], ['exClear','Clear today’s scores','今日の記録を消去']]) put(id,t(en,ja));
    $('exModeInput').options[0].textContent = t('Solo','1人');
    $('exModeInput').options[1].textContent = t('2-player relay','2人リレー');
    $('exModeInput').options[2].textContent = t('Practice · unranked','練習 · ランキング対象外');
    $('exMotion').options[0].textContent = t('Normal','標準');
    $('exMotion').options[1].textContent = t('Low motion','演出を軽減');
    levelLabels.forEach(([en,ja],i) => $('exLevel').options[i].textContent = t(en,ja));
    put('exPause', pauseAt === null ? t('Pause','一時停止') : t('Resume','再開'));
    if (phase === 'ready') reset();
  }
  translate(); leaderboard();
  return { translate, reset };
}

const demoFrames = [
  [9,'Fast is not enough.','速さだけでは、間に合わない。','Every deadline matters. Reproduce a late response, inspect its cause, and decide whether the next build passes.','必要なのは期限内の応答。遅れを再現し、原因を調べ、次のビルドを判定します。'],
  [12,'Reproduce the miss','期限超過を再現','Start One-Click Diagnosis. Keep the releases, priorities and workload matched. Read the fixed-priority miss count first.','ワンクリック診断を実行し、入力・優先度・負荷をそろえます。まず固定優先度で超過件数を見ます。'],
  [12,'Diagnose, then open the trace','診断から時系列を開く','Deadline Doctor suggests what to inspect. Time Microscope matches that input ID and shows when the client blocks and the receiver runs.','Doctorで調べる候補を見つけ、同じ入力IDのクライアントの待機とサーバーの実行を時系列で確認します。'],
  [12,'Apply inheritance and compare','優先度継承を適用して比較','Toggle only server priority inheritance. A lower IPC time can still leave a wake delay. Read the outcome and the component that consumed the deadline.','優先度継承だけを切り替えます。IPCが短縮しても起床遅延が残る場合があります。超過件数と遅れた区間を見ます。'],
  [10,'Keep a performance budget','性能予算を設ける','A shorter IPC response can leave a late wake. Save a baseline so the next run can fail a declared budget.','IPCが短くなっても起床遅延が残ることがあります。基準と予算を保存して、次回の性能悪化を検出します。'],
  [13,'Bring your own QNX app','自分のQNXプログラムを分析','The Deadline Lens SDK adds timing markers to independent C or C++ programs. Open the measured sensor or IPC example and diagnose a late input.','独自SDKでC/C++プログラムを計測できます。センサーやIPCの実測例を開き、遅れた入力を診断します。'],
  [10,'Replay the race or follow the Codelab','ゲームを再分析し、教材で学ぶ','Replay the same Sports Arena inputs under two QNX policies, or follow the ten-lesson Codelab. Created by Kato / 果糖.','ゲームの同一入力をQNXで比較し、10レッスンの教材で再現できます。Created by Kato / 果糖.'],
];
const total = demoFrames.reduce((sum,row) => sum+row[0], 0);
function mountDemo(root, t, pair, openTrace, livePair, openSdk) {
  root.innerHTML = '<section class="panel"><div class="section-top"><div><h2 id="demoTitle"></h2><p id="demoSub"></p></div><span class="badge simulation" id="demoSource">SIMULATION</span></div><progress id="demoProgress" max="68" value="0"></progress><div class="demo-card"><span id="stepBadge"></span><h3 id="stepTitle"></h3><p id="stepText"></p><p id="stepSample"></p></div><div class="actions"><button id="demoStart" type="button"></button><button id="demoPause" type="button" class="outline"></button><button id="demoSkip" type="button" class="outline"></button><button id="demoStop" type="button" class="outline"></button><button id="demoTrace" type="button" class="outline"></button><label><input id="demoLoop" type="checkbox"> <span id="demoLoopText"></span></label></div></section>';
  const $ = id => root.querySelector('#' + id);
  const sdk = document.createElement('button');
  sdk.type = 'button'; sdk.className = 'outline'; sdk.onclick = openSdk;
  $('demoTrace').after(sdk);
  let elapsed = 0, since = null, timer = 0, step = 0;
  function render() {
    $('demoProgress').value = elapsed;
    const row = demoFrames[step], data = pair();
    $('stepBadge').textContent = String(step+1).padStart(2,'0') + ' / ' + String(demoFrames.length).padStart(2,'0');
    $('stepTitle').textContent = t(row[1],row[2]); $('stepText').textContent = t(row[3],row[4]);
    const model = data?.a?.source === 'educational-simulation' && data?.b?.source === 'educational-simulation';
    $('demoSource').textContent = model ? 'SIMULATION' : livePair() ? 'LIVE QNX' : data?.a?.source === 'imported-qnx' ? 'IMPORTED DATA' : 'RECORDED QNX';
    if (data?.a && data?.b && [1,2,3].includes(step)) {
      const a = summary(data.a), b = summary(data.b);
      $('stepSample').textContent = t('Deadline misses','期限超過') + ' · A ' + a.misses + '/' + a.count + ' · B ' + b.misses + '/' + b.count;
    } else $('stepSample').textContent = '';
  }
  function select() {
    let edge = 0;
    const next = demoFrames.findIndex(row => { edge += row[0]; return elapsed < edge; });
    const index = next < 0 ? demoFrames.length - 1 : next;
    if (index !== step) { step = index; render(); }
    $('demoProgress').value = elapsed;
  }
  function pause() {
    if (timer) cancelAnimationFrame(timer);
    timer = 0; since = null; translate();
  }
  function tick(now) {
    if (since !== null) elapsed = Math.min(total, elapsed + Math.max(0, now - since)/1000);
    since = now;
    if (elapsed >= total && $('demoLoop').checked) elapsed = 0;
    select();
    if (elapsed < total) timer = requestAnimationFrame(tick);
    else pause();
  }
  function play() {
    if (timer) return;
    if (elapsed === total) elapsed = 0;
    since = null; timer = requestAnimationFrame(tick); select(); translate();
  }
  $('demoStart').onclick = () => { pause(); elapsed = 0; step = 0; play(); };
  $('demoPause').onclick = () => { if (timer) pause(); else play(); };
  $('demoStop').onclick = () => { pause(); elapsed = 0; step = 0; render(); };
  $('demoSkip').onclick = () => { elapsed = demoFrames.slice(0,step + 1).reduce((sum,row) => sum+row[0],0); select(); };
  $('demoTrace').onclick = openTrace;
  $('demoProgress').max = total;
  function translate() {
    $('demoTitle').textContent = t('Judge demo','審査員デモ');
    $('demoSub').textContent = t('A 78-second tour from a real-time deadline miss to an external application capture.', '期限超過の再現から外部プログラムの計測までを78秒で紹介します。');
    $('demoStart').textContent = t('Start over','最初から');
    $('demoPause').textContent = timer ? t('Pause','一時停止') : t('Resume','再開');
    $('demoSkip').textContent = t('Skip','次へ');
    $('demoStop').textContent = t('Stop','停止');
    $('demoTrace').textContent = t('Open Time Microscope','時間の顕微鏡を開く');
    sdk.textContent = t('Analyze Your App','自分のQNXプログラムを分析');
    $('demoLoopText').textContent = t('Loop','ループ');
    render();
  }
  translate();
  return { translate, pause, play };
}


return {mountTwins, mountExhibit, mountDemo};
})();
modules["app"] = (() => {
const { DEFAULTS, LIMITS, PRESETS, SOURCES, preset, simulatePair } = modules["model"];
const { normalizeRun, summary, compareRuns, METRICS, alignInputs, inputKey } = modules["metrics"];
const { importRuns } = modules["adapter"];
const { CAPSULE_SCHEMA, SOURCE_BYTE_LIMIT, makeCapsule, verifyCapsule } = modules["capsule"];
const { HEAT_LOAD, HEAT_DEADLINE, simulateHeatmap } = modules["heatmap"];
const { pickSamples } = modules["triage"];
const { POLICY_SCHEMA, qualityGate } = modules["quality"];
const { diagnose, diagnosePair, doctorText, doctorObservation } = modules["doctor"];
const { metricName, csv, buildReport } = modules["report"];
const { mountTwins, mountExhibit, mountDemo } = modules["extras-ui"];
const { connectNative } = modules["live"];
const { recoverySummary } = modules["recovery"];

const $ = id => document.getElementById(id);
const strings = {
  lab: '開発ラボ', twins: '学習センター', exhibit: '展示モード', demo: '審査員デモ', disconnected: 'QNX 未接続',
  headline: '速さだけでは、間に合わない。', lead: 'QNXの期限超過を再現し、原因を調べ、次のビルドの性能悪化を検出します。',
  review: '提出資料・進捗 ↗', labTitle: '障害注入ラボ・模擬', import: 'JSON 読込', run: 'A/B を実行', preset: 'シナリオ',
  period: '周期 (ms)', deadline: '期限 (ms)', load: 'CPU負荷 (ms)', count: '標本数', policy: 'スケジューラー',
  advanced: '詳細な実験条件', service: '処理時間 (ms)', cadence: 'N入力ごとに負荷', timeout: 'タイムアウト (ms)',
  input: '入力パターン', regular: '一定間隔', bursty: '集中', seed: 'ランダムシード', quantum: 'RR量子 (ms)', fault: '障害',
  none: 'なし', delay: '遅延', drop: '入力欠落', duplicate: '重複', reorder: '順序の異常', long: '処理時間増加', spike: '負荷集中',
  faultEvery: 'N入力ごとに発生', faultSize: '障害時間 (ms)', highPriority: 'クライアント優先度', midPriority: '負荷優先度',
  lowPriority: 'サーバー優先度', compare: 'A/B 比較', idleControl: '負荷ゼロの対照実験', report: '印刷用レポート',
  microscope: '時間の顕微鏡', traceExplain: '選択した標本のリリースが起点です。破線は待機やブロックを示します。',
  previous: '戻る', slow: 'スロー再生', pause: '一時停止', next: '次へ', sample: '標本', firstMiss: '最初の超過',
  maxDelay: '最大遅延箇所', zoom: '拡大率', unit: '単位', rules: '観測値からルールに沿って次の実験を提案します。',
  regression: '性能回帰と出力', regAbout: 'ベースライン比較は出所、継承設定、負荷・入力条件、時計をそろえます。',
  ipcCap: 'IPC p99 上限 (ms)', wakeCap: '起床 p99 上限 (ms)', maxCap: '全体最大 上限 (ms)', missCap: '期限超過率 上限 (%)',
  historyTitle:'以前のr2報告に基づくQNX 8.0の事例', historyLoad:'12 ms負荷・10 ms期限では、3回の各24標本で24/24件から0/24件へ。無負荷では両条件とも0/24件でした。',
  historyRelay:'別の2入力リレーではIPC p99が12.422 msから0.260 msに短縮しても、両条件で2件とも期限超過しました。残った遅れは起床遅延から調べます。',
  historyCaveat:'r2の保存済み生ログで照合した事例です。数値は該当するQEMU構成での観測結果です。',
  startJudge:'審査員デモを開始', openLab:'開発ラボを開く', playArena:'スポーツアリーナで遊ぶ',
  capsuleIntro:'生データと集計結果を共有し、SHA-256で照合できます。', capsuleSave:'Capsuleを保存', capsuleLoad:'検証して開く',
  triageTitle:'重要な入力を選ぶ', triageGo:'入力を調べる',
  heatmapIntro:'SIMULATION · 各条件24入力、周期20 ms。Aは固定優先度、Bは優先度継承あり。', heatmapRun:'16条件を模擬計算',
  heatmapMetric:'セル内の指標', heatmapMiss:'期限超過率', heatmapIPC:'IPC p95', heatmapWake:'起床遅延 p95', heatmapMax:'全体遅延の最大',
  guideIntro:'選んだ負荷で2回実験し、遅れた入力を同じIDで追跡します。', guidedRun:'模擬シナリオを診断',
  guidedTrace:'同じ入力を観察', guidedDoctor:'診断を読む', guidedSave:'継承ありを基準に保存', guidedDownload:'基準JSONを保存',
  exportPolicy:'性能基準JSONを保存', candidate: '比較候補', saveBase: 'ベースラインを保存', checkBudget: '予算と回帰を判定',
  nativeControls:'QNXの実測条件', nativeLoad:'優先度逆転・CPU負荷12 ms', nativeIdle:'負荷ゼロ対照',
  nativeRun:'ライブQNXで診断', nativeCancel:'QNX実験を中止', nativeReconnect:'QNXに再接続',
  nativeHeatmap:'QNXで6条件を計測', recordedRun:'保存済みQNXの比較を開く',
  recordedHeatmap:'保存済みQNXの6条件を開く',
  recoveryIntro:'専用のQNX子サーバーでタイムアウトを発生させ、再起動後の初回応答まで計測します。',
  nativeRecovery:'QNXで復旧を計測', recordedRecovery:'復旧の実測記録を開く',
  analyzeApp:'自分のQNXプログラムを分析', presentation:'プレゼンテーション表示', labCard:'QNXで期限超過を再現し、対策を比較します。',
  sdkCard:'自作のC/C++プログラムを計測し、ログを分析します。', arenaCard:'リレーを遊び、同じ入力をQNXで比較します。',
  learningCard:'Codelab、ロボット教材、搬送教材で学びます。', sdkIntro:'QNXの実測例または自分の計測ファイルを開きます。出所と時計を明示します。',
  sensorPair:'周期センサーの実測を比較', ipcPair:'IPCサービスの実測を比較', importSdk:'SDK JSONを1〜2件読み込む',
  instrumentSteps:'プログラムに計測を追加', stepSdk:'deadline_lens.h と deadline_lens.c をQNXビルドに追加します。',
  stepEvents:'固定容量を確保し、予定時刻、期限、開始・終了、IPCイベントを記録します。', stepExport:'QNX 8.0で実行し、計測終了後にJSONを出力します。',
  stepAnalysis:'読み込んで超過した入力を確認し、比較可能な基準を保存します。', copySnippet:'計測コードをコピー', sdkGuide:'API・ビルド手順', sdkSample:'検証済みのセンサーソース',
};
const initialText = new Map([...document.querySelectorAll('[data-t]')].map(el => [el, el.textContent]));
let locale = 'en', pair, aligned = [], guided = false, selected = 0, playing = 0, baseline, zoom = 1;
let original = null, sourcePolicy = null, importRevision = 0, heatCells = new Map(), important = {};
let livePair = false, runningNative = false, stopNative = false, heatSource = 'model';
let lastGate = null;
const tr = (en, ja) => locale === 'ja' ? ja : en;
const msFields = ['periodUs', 'deadlineUs', 'loadUs', 'serviceUs', 'timeoutUs', 'delayUs', 'quantumUs'];
const fields = Object.keys(DEFAULTS).filter(key => key !== 'inherit');
const form = $('config'), label = Object.fromEntries(fields.map(key => [key, form.elements.namedItem(key)]));
const l = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const fmt = (x, digits = 3) => x == null ? '—' : (x / 1000).toFixed(digits);
const typeName = (run, key) => run?.instrumentation?.factor === 'cpu-load' ? key + ' · ' + tr('CPU budget', 'CPU負荷') + ' ' + fmt(run.settings.loadUs,0) + ' ms'
  : (!run || run.settings.inherit == null) ? key + ' · ' + tr('Mode unspecified', 'モード未指定')
  : key + ' · ' + (run.settings.inherit ? tr('Priority inheritance', '優先度継承あり') : tr('Fixed priority', '固定優先度'));
const sourceLabel = run => run.source === 'educational-simulation' ? tr('SIMULATION · EDUCATIONAL MODEL', 'SIMULATION · 教育用模擬')
  : livePair && (pair?.a === run || pair?.b === run) ? 'LIVE QNX · ' + run.environment.qnxVersion
  : run.source === 'recorded-qnx' ? 'RECORDED QNX · ' + (run.environment.qnxVersion ?? '—') : SOURCES[run.source];
const svgNs = 'http://www.w3.org/2000/svg';
function svg(tag, properties) {
  const node = document.createElementNS(svgNs, tag);
  for (const [key, value] of Object.entries(properties)) node.setAttribute(key, value);
  return node;
}
function failure(message) { $('error').textContent = message ?? ''; $('error').hidden = !message; }
function show(id) {
  document.body.dataset.view = id;
  for (const name of ['lab', 'sdk', 'twin', 'exhibit', 'demo']) {
    $(name + 'View').hidden = name !== id;
    $(name + 'Tab').setAttribute('aria-pressed', String(name === id));
  }
  if (id !== 'lab') stop();
  if (id !== 'demo') demo.pause();
  if (id !== 'exhibit') exhibit.reset();
  refreshHeader();
}
function refreshHeader() {
  const active = !$('exhibitView').hidden ? tr('HOST-SIDE TEST · BROWSER SCORING','HOST-SIDE TEST · ブラウザ採点')
    : !$('sdkView').hidden ? tr('READY TO IMPORT','読み込み待ち')
    : $('labView').hidden || !pair ? tr('SIMULATION · EDUCATIONAL MODEL','SIMULATION · 教育用模擬')
    : pair.b && pair.a.source !== pair.b.source ? tr('MIXED DATA SOURCES','出所が混在') : sourceLabel(pair.a);
  $('source').textContent = active;
  const connection = live.state?.status === 'ready' ? tr('QNX connected', 'QNX接続済み') :
    live.state?.status === 'starting' ? tr('QNX starting', 'QNX起動中') : tr('QNX disconnected','QNX未接続');
  $('qnxDevice').textContent = connection;
  $('stickySource').textContent = active + ' · ' + connection;
  $('stickySource').classList.toggle('recorded',!!pair && !$('labView').hidden && [pair.a,pair.b].some(run => run?.source==='recorded-qnx'));
}
const live = connectNative(updateLiveControls);
function updateLiveControls() {
  if (!live.available) return;
  const state = live.state;
  $('nativeControls').hidden = false;
  $('nativeHeatmap').hidden = false;
  $('nativeRecovery').hidden = false;
  for (const button of ['nativeRun', 'nativeHeatmap', 'nativeRecovery']) {
    $(button).disabled = runningNative || state.status !== 'ready' || state.busy || state.playing;
  }
  $('nativeCancel').disabled = !runningNative || stopNative;
  $('nativeReconnect').disabled = state.status !== 'disconnected';
  refreshHeader();
}
function openRaw(raw, measuredNow = false) {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
  const data = importRuns(JSON.parse(text.replace(/^\uFEFF/, '')));
  setPair(data.a, data.b, Boolean(data.b), text, null, measuredNow);
  return data;
}
async function nativeRun(sweep = false, quick = false) {
  if (runningNative) return;
  runningNative = true; stopNative = false; updateLiveControls(); failure();
  const status = sweep ? $('heatmapStatus') : $('nativeStatus');
  const started = tr('Measuring both arms on QNX…', 'QNXで両条件を計測中…');
  status.textContent = started;
  $('nativeStatus').textContent = started;
  try {
    if (sweep) {
      heatSource = 'live'; heatCells = new Map(); renderHeatmap();
      const cells = [8000, 10000, 15000].flatMap(deadlineUs => [0, 12000].map(loadUs => ({ deadlineUs, loadUs })));
      for (const [index, config] of cells.entries()) {
        if (stopNative) break;
        status.textContent = `LIVE QNX · ${index + 1}/${cells.length}`;
        const raw = await live.compare({ ...config, periodUs: 10000, count: 24,
          order: index % 2 ? 'inherit-first' : 'fixed-first' });
        if (!raw) break;
        const data = importRuns(raw);
        heatCells.set(`${config.deadlineUs}:${config.loadUs}`, { a: summary(data.a), b: summary(data.b),
          pair: data, raw: JSON.stringify(raw, null, 2), live: true });
        renderHeatmap();
      }
    } else {
      const raw = await live.compare({ periodUs: 10000, deadlineUs: 10000, loadUs: Number($('nativeScenario').value),
        count: quick ? 24 : Number($('nativeCount').value), order: 'fixed-first' });
      if (raw) openRaw(raw, true);
    }
    status.textContent = stopNative ? tr('Cancelled. QNX reconnects automatically.', '中止しました。QNXに自動で再接続します。') :
      sweep ? tr(`${heatCells.size} QNX cells measured. Remaining cells are unmeasured.`, `QNXで${heatCells.size}条件を実測しました。残りは未計測です。`) :
      tr('QNX comparison complete. Inspect the matched inputs and check the performance gate.', 'QNX実測が完了しました。同じ入力の観察と性能ゲートを実行できます。');
  } catch (error) { status.textContent = error.message; }
  finally {
    if (sweep) $('nativeStatus').textContent = status.textContent;
    runningNative = false; updateLiveControls();
  }
}
$('nativeRun').onclick = () => void nativeRun();
$('nativeHeatmap').onclick = () => void nativeRun(true);
$('nativeCancel').onclick = async () => {
  stopNative = true; updateLiveControls();
  try { await live.cancel(); } catch (error) { $('nativeStatus').textContent = error.message; }
};
$('nativeReconnect').onclick = async () => {
  try { await live.reconnect(); } catch (error) { $('nativeStatus').textContent = error.message; }
};
async function recording(name) {
  const embedded = $('embedded-' + name);
  if (embedded) return embedded.textContent;
  const response = await fetch('./evidence/' + name + '.json');
  if (!response.ok) throw new Error(tr('Recording unavailable.', '記録を読み込めません。'));
  return response.text();
}
async function openRecorded() {
  try { openRaw(await recording('recorded-qnx')); } catch (error) { failure(error.message); }
}
$('recordedRun').hidden = false;
$('recordedRun').onclick = openRecorded;
$('recordedHeatmap').onclick = async () => {
  if (runningNative) return;
  try {
    const datasets = JSON.parse(await recording('recorded-heatmap'));
    const cells = new Map();
    for (const raw of datasets) {
      const data = importRuns(raw), { deadlineUs, loadUs } = data.a.settings;
      cells.set(`${deadlineUs}:${loadUs}`, { a:summary(data.a), b:summary(data.b), pair:data, raw:JSON.stringify(raw,null,2) });
    }
    heatCells = cells; heatSource = 'recorded'; renderHeatmap();
    $('heatmapStatus').textContent = tr('Six archived QNX conditions. Select a cell to inspect the measured inputs.', '保存済みのQNX実測6条件です。セルを開いて入力を確認できます。');
  } catch (error) { $('heatmapStatus').textContent = error.message; }
};
async function openSdkRecording(name) {
  try {
    openRaw(await recording(name));
    show('lab'); focusSection('compareTitle');
  } catch (error) { $('sdkStatus').textContent = error.message; }
}
$('sdkSensor').onclick = () => void openSdkRecording('sdk-sensor-pair');
$('sdkIpc').onclick = () => void openSdkRecording('sdk-ipc-pair');
$('sdkImport').onclick = () => $('sdkInput').click();
$('sdkInput').onchange = async event => {
  const files = [...event.target.files]; event.target.value = '';
  if (!files.length) return;
  const revision = ++importRevision;
  try {
    if (files.length > 2 || files.reduce((total, file) => total + file.size, 0) > SOURCE_BYTE_LIMIT)
      throw new Error(tr('Choose up to two JSON files within the combined 5 MB limit.', '合計5 MB以内のJSONを2件まで選んでください。'));
    const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const texts = await Promise.all(files.map(async file => decode.decode(await file.arrayBuffer())));
    const arms = texts.map(raw => JSON.parse(raw.replace(/^\uFEFF/, '')));
    if (arms.some(input => input?.schema !== 'deadline-lens/instrumentation/v1') &&
        !(arms.length === 1 && arms[0]?.a?.schema === 'deadline-lens/instrumentation/v1' && arms[0]?.b?.schema === 'deadline-lens/instrumentation/v1'))
      throw new Error(tr('Choose SDK capture files. Use Lab Import JSON for previous QNX data or Capsules.', 'SDK計測ファイルを選んでください。既存QNXデータやCapsuleは開発ラボのJSON読込を使用してください。'));
    if (revision !== importRevision) return;
    const raw = texts.length === 1 ? texts[0] : '{"a":' + texts[0].replace(/^\uFEFF/,'') + ',"b":' + texts[1].replace(/^\uFEFF/,'') + '}';
    openRaw(raw); show('lab'); focusSection('compareTitle');
  } catch (error) { if (revision === importRevision) $('sdkStatus').textContent = error.message; }
};
$('sdkCopy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('sdkCode').textContent);
    $('copyStatus').textContent = tr('Snippet copied.','コードをコピーしました。');
  } catch {
    const range = document.createRange(); range.selectNodeContents($('sdkCode'));
    getSelection().removeAllRanges(); getSelection().addRange(range);
    $('copyStatus').textContent = tr('Snippet selected. Press Ctrl+C to copy.','コードを選択しました。Ctrl+Cでコピーできます。');
  }
};
function showRecovery(result, liveNow) {
  const data = recoverySummary(result.events);
  if (!data.complete) throw new Error('Incomplete recovery recording.');
  const list = l('ol');
  for (const event of result.events) list.append(l('li', `${event.kind} · ${fmt(event.atUs)} ms`));
  $('recoveryResult').replaceChildren(l('p', `${liveNow ? 'LIVE QNX' : 'RECORDED QNX'} ${result.qnx} · ` +
    tr('Timeout → first valid reply', 'タイムアウト → 最初の正常応答') + ` · ${fmt(data.recoveryUs)} ms`), list);
}
$('recordedRecovery').onclick = async () => {
  try { showRecovery(JSON.parse(await recording('qnx-recovery')), false); }
  catch (error) { $('recoveryResult').textContent = error.message; }
};
$('nativeRecovery').onclick = async () => {
  $('nativeRecovery').disabled = true;
  try { showRecovery(await live.recover(), true); }
  catch (error) { $('recoveryResult').textContent = error.message; }
  finally { updateLiveControls(); }
};
function fill(config) {
  for (const key of fields) label[key].value = msFields.includes(key) ? config[key] / 1000 : config[key];
}
function updatePresetLabels() {
  const id = $('preset').value || PRESETS[0].id;
  $('preset').replaceChildren(...PRESETS.map(p => {
    const option = l('option', tr(p.en, p.ja)); option.value = p.id; return option;
  }));
  $('preset').value = id;
  const p = PRESETS.find(item => item.id === id);
  $('presetGoal').textContent = tr(p.goal, p.goalJa);
}
function run(withGuide = false) {
  try {
    const raw = Object.fromEntries(fields.map(key => {
      const input = label[key];
      return [key, input.type === 'number' ? msFields.includes(key) ? Math.round(input.valueAsNumber * 1000) : input.valueAsNumber : input.value];
    }));
    const result = simulatePair(raw);
    setPair(normalizeRun(result.a), normalizeRun(result.b), withGuide);
  } catch (error) { failure(error.message); }
}
function setPair(a, b = null, withGuide = false, raw = null, policy = null, measuredNow = false) {
  stop();
  pair = { a, b }; livePair = measuredNow; original = raw; sourcePolicy = policy; aligned = alignInputs(a,b); guided = withGuide; selected = 0; failure();
  lastGate = null;
  $('budget').textContent = '';
  $('capsuleStatus').textContent = '';
  $('guidedStatus').textContent = '';
  render();
}
function stop() {
  if (playing) clearInterval(playing);
  playing = 0;
  $('play').textContent = tr('Slow play', 'スロー再生');
}
function choose(n) {
  selected = Math.min(Math.max(0,n), Math.max(0,aligned.length-1));
  $('sample').value = selected; renderTrace();
}
function download(filename, type, content, showInBrowser = false) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = l('a');
  a.href = url;
  if (showInBrowser) { a.target = '_blank'; a.rel = 'noopener'; }
  else a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), showInBrowser ? 120000 : 1500);
}
function chart(run, ymax) {
  const chart = svg('svg', { viewBox: '0 0 600 150', class: 'plot', role: 'img',
    'aria-label': tr('Sample elapsed time and deadline overlay', '標本の全体応答と期限') });
  const rows = run.samples;
  const skip = Math.max(1, Math.ceil(rows.length / 180));
  const display = [];
  for (let i = 0; i < rows.length; i += skip) {
    const segment = rows.slice(i, i + skip).filter(s => s.elapsedUs != null);
    if (segment.length) display.push({ index: i, value: Math.max(...segment.map(s => s.elapsedUs)), missed: segment.some(s => s.missed) });
  }
  const y = x => 126 - x / Math.max(ymax, 1) * 108;
  const w = 550 / Math.max(display.length, 1);
  for (const at of [0, ymax / 2, ymax]) {
    chart.append(svg('line', { x1: 35, x2: 590, y1: y(at), y2: y(at), stroke: '#2a4560' }));
    const text = svg('text', { x: 4, y: y(at) + 4, fill: '#a4b5cc', 'font-size': '9' });
    text.textContent = fmt(at, 1); chart.append(text);
  }
  for (const row of display) chart.append(svg('rect', { x: 36 + row.index / rows.length * 550,
    y: y(row.value), width: Math.min(19, Math.max(1, w * .68)), height: Math.max(1, 126 - y(row.value)),
    fill: row.missed ? 'var(--orange)' : 'var(--cyan)', opacity: .88 }));
  if (run.settings.deadlineUs != null && run.settings.deadlineUs <= ymax)
    chart.append(svg('line', { x1: 35, x2: 590, y1: y(run.settings.deadlineUs), y2: y(run.settings.deadlineUs),
      stroke: '#edf4ff', 'stroke-dasharray': '5 5', opacity: '.9' }));
  const unit = svg('text', { x: 4, y: 143, fill: '#a4b5cc', 'font-size': '10' });
  unit.textContent = 'ms'; chart.append(unit);
  return chart;
}
function render() {
  if (!pair) return;
  refreshHeader();
  const runs = [pair.a, pair.b].filter(Boolean), totals = runs.map(summary);
  const comparison = pair.b && compareRuns(pair.a, pair.b, 'ab');
  const variant = pair.a.instrumentation?.factor;
  const changed = variant === 'cpu-load' ? tr('Matched input schedule · CPU load comparison','同一入力スケジュール・CPU負荷の比較')
    : tr('Matched inputs and workload · inheritance comparison', '同一入力と負荷で優先度継承を比較');
  const title = comparison ? comparison.comparable ? changed
    : tr('Unmatched conditions', '比較条件に不一致・欠損') : tr('Single imported run', 'インポートした単一実験');
  $('experiment').textContent = title + ' · ' + tr('duration', '実験時間') + ' ' +
    (pair.a.durationUs == null ? '—' : (pair.a.durationUs / 1e6).toFixed(2) + ' s') +
    (pair.a.startedAt ? ' · ' + pair.a.startedAt + ' → ' + (pair.a.endedAt ?? '—') : '');
  if (pair.a.instrumentation) $('experiment').textContent += ' · ' + pair.a.instrumentation.task +
    ' · SDK ' + pair.a.softwareVersion + ' · ' + tr('lost markers','欠落マーカー') + ' ' + [pair.a,pair.b].filter(Boolean).map(r=>r.instrumentation?.dropped ?? '—').join('/');
  if (comparison && !comparison.comparable) $('experiment').textContent += ' · ' + comparison.reasons.join(', ');
  const max = Math.max(...totals.map((s, i) => Math.max(s.metrics.elapsedUs.max ?? 0, runs[i].settings.deadlineUs ?? 0)), 1);
  $('cases').replaceChildren(...runs.map((r, i) => {
    const s = totals[i], card = l('article', null, 'case case-' + (i ? 'b' : 'a'));
    card.append(l('h3', typeName(r, i ? 'B' : 'A')), l('p', sourceLabel(r), 'micro'));
    const kpi = l('div', null, 'kpi');
    kpi.append(l('strong', s.misses + '/' + (s.outcomeCount || '—')), l('span', tr('deadline misses', '期限超過') +
      (s.missRate === null ? '' : ' · ' + (100 * s.missRate).toFixed(1) + '%')));
    const strip = l('div', null, 'metric-strip');
    const periodic = r.instrumentation?.profile === 'periodic';
    for (const [value, caption] of [[fmt(s.metrics[periodic ? 'workUs' : 'ipcUs'].p99) + ' ms', periodic ? tr('Work p99','処理 p99') : 'IPC p99'], [fmt(s.metrics.wakeUs.p99) + ' ms', tr('Wake p99','起床 p99')],
      [fmt(s.metrics.elapsedUs.max) + ' ms', tr('Max elapsed','全体最大')], [s.timeouts + ' / ' + s.count, tr('Timeouts','タイムアウト')]]) {
      const item = l('div'); item.append(l('b', value), l('span', caption)); strip.append(item);
    }
    card.append(kpi, strip, chart(r, max), l('p', tr('End-to-end time · dashed line shows the deadline.', '全体応答時間・破線は期限。'), 'micro'));
    const details = l('details'), scroll = l('div', null, 'table-scroll'), table = l('table');
    details.append(l('summary', tr('All metrics (ms)', 'すべての指標 (ms)')));
    const heading = table.createTHead().insertRow();
    for (const title of [tr('Metric', '指標'), 'n', 'Mean', 'p50', 'p95', 'p99', 'Max']) heading.append(l('th', title));
    for (const key of METRICS) {
      const row = table.insertRow(), m = s.metrics[key];
      row.append(l('th', metricName(key, locale)), l('td', m.n), ...['mean', 'p50', 'p95', 'p99', 'max'].map(k => l('td', fmt(m[k]))));
    }
    scroll.append(table); details.append(scroll); card.append(details);
    return card;
  }));
  $('sample').max = Math.max(0,aligned.length-1);
  $('sample').value = selected;
  renderTrace();
  renderDoctor();
  renderGuided();
  renderTriage();
  renderHeatmap();
  twins.refresh();
  $('ipcCap').closest('label').querySelector('span').textContent = (pair.b ?? pair.a).instrumentation?.profile === 'periodic'
    ? tr('Work p99 cap (ms)','処理 p99 上限 (ms)') : tr('IPC p99 cap (ms)','IPC p99 上限 (ms)');
}
function renderGuided() {
  $('guidedSummary').hidden = !guided;
  if (!guided) return;
  $('guidedSave').textContent = pair.b?.settings.inherit === true ? tr('Save inherited baseline','継承ありを基準に保存') : tr('Save condition B as baseline','条件Bを基準に保存');
  const a = summary(pair.a), b = summary(pair.b);
  const cards = [
    [pair.a.source === 'educational-simulation' || livePair ? tr('1 · Reproduce','1 · 再現') : tr('1 · Inspect recording','1 · 記録を確認'), typeName(pair.a,'A'), a],
    [tr('2 · Inspect','2 · 診断'), tr('Open the same input in Time Microscope, then inspect the Doctor’s evidence.',
      '時間の顕微鏡で同じ入力を開き、Doctorで原因候補と根拠を確認します。'), null],
    [tr('3 · Compare','3 · 比較'), typeName(pair.b,'B'), b],
  ];
  $('guidedResults').replaceChildren(...cards.map(([title,detail,s]) => {
    const card = l('article');
    card.append(l('h3',title),l('p',detail));
    if (s) card.append(l('strong',s.misses+'/'+s.outcomeCount+' '+tr('misses','期限超過')));
    return card;
  }));
}
const triageLabels={
  firstMiss:['First deadline miss','最初の期限超過'],
  maxOverrun:['Largest deadline overrun','最大の期限超過'],
  maxIPC:['Largest IPC response','最大IPC応答時間'], maxWake:['Largest wake delay','最大起床遅延'],
  improved:['Largest IPC improvement','IPCの最大改善'], worsened:['Largest IPC regression','IPCの最大悪化'],
  sharedMiss:['Both arms missed','両条件で超過'], missing:['Missing data','欠損データ']
};
function renderTriage() {
  const menu=$('triageSelector'), saved=menu.value;
  important=pickSamples(pair.a,pair.b);
  menu.replaceChildren(...Object.entries(important).map(([key,item])=>{
    const titles=triageLabels[key];
    const option=l('option',tr(...titles)+(item ? ' · ID '+item.id : ' · '+tr('No match','該当なし')));
    option.value=key; option.disabled=!item; return option;
  }));
  if (important[saved]) menu.value=saved;
  else menu.value=Object.keys(important).find(key=>important[key])??'';
  $('triageGo').disabled=!menu.value;
  $('triageStatus').textContent='';
}
function renderHeatmap() {
  const table=$('heatmapGrid'), metric=$('heatmapMetric').value;
  $('heatmapIntro').textContent = heatSource !== 'model' ? (heatSource === 'live' ? 'LIVE QNX' : 'RECORDED QNX') +
    tr(' · 24 inputs per arm, 10 ms period. The grid marks unmeasured conditions.', ' · 各条件24入力、周期10 ms。測っていないセルは未計測と表示します。') :
    tr('SIMULATION · 24 inputs per arm, 20 ms period. A is fixed priority and B uses inheritance.', strings.heatmapIntro);
  table.replaceChildren();
  const heading=table.createTHead().insertRow();
  heading.append(l('th',tr('Deadline ↓ / load →','期限 ↓ / 負荷 →')));
  for (const load of HEAT_LOAD) heading.append(l('th',fmt(load,0)+' ms'));
  const body=table.createTBody();
  function read(s) {
    if (metric==='miss') return (s.missRate==null ? '—':(100*s.missRate).toFixed(0)+'%');
    const value=metric==='ipc' ? s.metrics.ipcUs.p95 : metric==='wake' ? s.metrics.wakeUs.p95 : s.metrics.elapsedUs.max;
    return fmt(value)+' ms';
  }
  for(const deadline of HEAT_DEADLINE) {
    const row=body.insertRow(), label=l('th',fmt(deadline,0)+' ms'); label.scope='row'; row.append(label);
    for(const load of HEAT_LOAD) {
      const td=row.insertCell(), cell=heatCells.get(deadline+':'+load);
      if(!cell) {td.textContent=tr('Unmeasured','未計測');continue;}
      const button=l('button',null,'heat-cell');
      button.type='button'; button.dataset.cell='ready';
      button.dataset.outcome=cell.a.missRate || cell.b.missRate ? 'miss':'clear';
      button.append(l('span','A '+read(cell.a)),l('span','B '+read(cell.b)),l('small','n='+cell.a.count+'/'+cell.b.count));
      button.onclick=()=>{
        if (!cell.raw) { $('preset').value='inversion'; fill(cell.pair.a.settings); updatePresetLabels(); }
        setPair(normalizeRun(cell.pair.a),normalizeRun(cell.pair.b),true,cell.raw ?? null,null,Boolean(cell.live));
        focusSection('guidedTitle');
      };
      td.append(button);
    }
  }
}
function updateDetail() {
  const shown=$('labView').dataset.level!=='basic';
  $('detailToggle').setAttribute('aria-pressed',String(shown));
  $('detailToggle').textContent=shown ? tr('Technical view · switch to essentials','詳細表示 · 基本表示へ') :
    tr('Essential view · show technical tools','基本表示 · 詳細ツールへ');
}
function focusSection(id) {
  const section = $(id);
  section.tabIndex = -1; section.focus({preventScroll:true}); section.scrollIntoView({block:'start'});
}
const lanes = [['high','High client','高：クライアント'], ['middle','Mid workload','中：CPU負荷'], ['low','Low server','低：サーバー'], ['link','Transport','通信']];
function renderTrace() {
  const displayed = [[pair.a, 'A'], ...(pair.b ? [[pair.b, 'B']] : [])];
  const selection = aligned[selected];
  const rows = displayed.map(([,key]) => selection?.[key.toLowerCase()]);
  const origins = rows.map(row => row?.releaseUs ?? row?.events.reduce((min,e) => Math.min(min,e.at),Infinity));
  const range = Math.max(1000, ...rows.flatMap((row,i) => {
    if (!row || !Number.isFinite(origins[i])) return [];
    return [row.deadlineUs == null ? 0 : row.deadlineUs-origins[i],
      ...row.events.map(e => (e.end ?? e.at) - origins[i])];
  }));
  const unit = $('unit').value;
  const magnitude = unit === 's' ? 1e6 : unit === 'ms' ? 1e3 : 1;
  const disp = value => (value / magnitude).toFixed(unit === 's' ? 5 : unit === 'ms' ? 2 : 0) + ' ' + (unit === 'us' ? 'µs' : unit);
  const textFor = event => event.kind + ' · ' + disp(event.at) + (event.end == null ? '' : ' → ' + disp(event.end)) +
    ' · ' + event.basis + (event.detail === undefined ? '' : ' · p' + event.detail) + (event.code == null ? '' : ' · code ' + event.code);
  $('traces').replaceChildren(...displayed.map(([r, key], index) => {
    const box = l('section', null, 'tracebox case-' + key.toLowerCase());
    box.append(l('h3', typeName(r, key)), l('p', sourceLabel(r), 'micro'));
    const row = rows[index];
    if (!row) { box.append(l('p', tr('This input ID is absent from this run.', 'この条件に同じ入力IDの標本がありません。'))); return box; }
    box.append(l('p','ID '+inputKey(row)+' · '+(row.missed === null ? tr('Outcome unknown','期限判定なし') :
      row.missed ? tr('Deadline missed','期限超過') : tr('Met deadline','期限内'))+' · '+tr('Receive wait','受信待ち')+' '+(row.queueWaitUs == null ? '—' : disp(row.queueWaitUs)),'micro'));
    if (!Number.isFinite(origins[index])) { box.append(l('p',tr('No timestamp origin recorded.','時刻の基準がありません。'))); return box; }
    if (row.releaseUs == null) box.append(l('p',tr('Relative to first event; release unavailable.','リリース不明のため最初のイベントを起点に表示。'),'micro'));
    const scroll = l('div', null, 'trace-scroll'), track = l('div', null, 'track');
    track.style.setProperty('--zoom', zoom);
    const base = origins[index];
    const events = row.events.slice(0,240);
    if (row.deadlineUs != null && !events.some(event=>event.kind === 'deadline'))
      events.push({at:row.deadlineUs,lane:'link',kind:'deadline',basis:'inferred'});
    const list = l('label',tr('Event details','イベント詳細'),'event-list');
    const menu = l('select');
    const placeholder = l('option',tr('Select event','イベントを選択')); placeholder.value = ''; menu.append(placeholder);
    const details = e => { $('eventDetail').textContent = key + ' #' + row.id + ' · ' + textFor({ ...e, at: e.at - base, end: e.end === undefined ? undefined : e.end - base }); };
    for (const [lane, en, ja] of lanes) {
      const bar = l('div', null, 'lane'); bar.append(l('span', tr(en, ja), 'lane-label'));
      for (const e of events.filter(event => event.lane === lane)) {
        const percentage = x => Math.max(0, Math.min(99.7, (x - base) / range * 100));
        const marker = l('button', null, 'event ' + (e.end == null ? 'point ' : 'interval ') + lane + ' ' + e.kind + ' ' + e.basis);
        marker.type = 'button';
        marker.style.left = percentage(e.at) + '%';
        if (e.end != null) marker.style.width = Math.max(.6, percentage(e.end) - percentage(e.at)) + '%';
        marker.title = textFor(e); marker.setAttribute('aria-label', textFor(e));
        marker.tabIndex = -1;
        marker.addEventListener('click', () => details(e));
        bar.append(marker);
      }
      track.append(bar);
    }
    const axis = l('div', null, 'axis');
    axis.append(...Array.from({ length: 6 }, (_, i) => l('span', disp(range * i / 5))));
    track.append(axis); scroll.append(track); box.append(scroll);
    for (const [i,e] of events.entries()) {
      const option = l('option',textFor({...e,at:e.at-base,end:e.end == null ? undefined : e.end-base}));
      option.value = String(i); menu.append(option);
    }
    menu.onchange = () => { if (menu.value !== '') details(events[Number(menu.value)]); };
    if (events.length) { list.append(menu); box.append(list); }
    return box;
  }));
  const scrolls = [...$('traces').querySelectorAll('.trace-scroll')];
  for (const source of scrolls) source.addEventListener('scroll', () => {
    for (const destination of scrolls) if (destination !== source && Math.abs(destination.scrollLeft - source.scrollLeft) > 1)
      destination.scrollLeft = source.scrollLeft;
  }, { passive: true });
  $('sampleNumber').value = selection ? (selected+1)+' / '+aligned.length+' · ID '+selection.id : '0 / 0';
  $('eventDetail').textContent = tr('Select an event for its relative timestamp and data basis.', 'イベントを選ぶと相対時刻と記録区分を表示します。');
}
function renderDoctor() {
  const items = [...(pair.b ? diagnosePair(pair.a, pair.b).map(f => ['A/B', f]) : []),
    ...diagnose(pair.a).finding.map(f => ['A', f]), ...(pair.b ? diagnose(pair.b).finding.map(f => ['B', f]) : [])];
  const target = $('findings'); target.replaceChildren();
  for (const [key,run] of [['A',pair.a],['B',pair.b]]) {
    if (!run) continue;
    const {settings:cfg,samples}=run;
    const relevant=samples.flatMap(row=>row.events.filter(event=>event.kind==='priority-change'));
    const modeled=run.source==='educational-simulation';
    const noted=relevant.filter(event=>event.basis===(modeled ? 'simulated':'observed')).length;
    target.append(l('p',key+' · '+tr('Load','負荷')+' '+fmt(cfg.loadUs)+' ms · '+tr('Period','周期')+' '+fmt(cfg.periodUs)+' ms · n='+samples.length+
      ' · '+tr(modeled ? 'Modeled priority transitions':'Observed event-log priority transitions',modeled ? 'モデル上の優先度変化':'イベントログで観測した優先度変化')+' '+(noted||'—'),'micro'));
  }
  for (const [key, f] of items) {
    const section = l('article', null, 'finding'), words = doctorText(f.code, locale);
    section.append(l('div', key + ' · ' + ({ high: tr('High','高'), note: tr('Note','参考'), warning: tr('Review','要確認') }[f.severity]) +
      ' · n=' + f.count, f.severity === 'high' ? 'label-high' : 'label-note'),
      l('h3',words.title), l('p',words.interpretation));
    const observations=l('ul',null,'finding-values');
    observations.append(...doctorObservation(f,locale).map(item=>l('li',item)));
    section.append(observations,l('p',tr('Next experiment · ','次の実験 · ')+words.next));
    if (f.sampleIds.length) {
      const arm = (f.arm ?? key) === 'A' ? pair.a : pair.b ?? pair.a;
      const cited = arm.samples.find(s => s.id === f.sampleIds[0]);
      const button = l('button', tr('Inspect input ', '入力を確認 ') + (cited ? inputKey(cited) : f.sampleIds[0]), 'outline');
      button.type = 'button';
      button.addEventListener('click', () => {
        const i = cited ? aligned.findIndex(entry => entry.id === inputKey(cited)) : -1;
        if (i >= 0) { choose(i); $('microscope').scrollIntoView({ block:'start' }); }
      });
      section.append(button);
    }
    target.append(section);
  }
}
$('labTab').onclick = () => show('lab'); $('twinTab').onclick = () => show('twin'); $('exhibitTab').onclick = () => show('exhibit'); $('demoTab').onclick = () => show('demo');
$('sdkTab').onclick = $('openSdk').onclick = () => { show('sdk'); focusSection('sdkHeading'); };
$('openLearning').onclick = () => { show('twin'); focusSection('twinHeading'); };
$('presentation').onclick = () => {
  const enabled = document.body.dataset.presentation !== 'true';
  document.body.dataset.presentation = String(enabled);
  $('presentation').setAttribute('aria-pressed', String(enabled));
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); demo.pause(); } });
$('language').onclick = () => {
  locale = locale === 'en' ? 'ja' : 'en';
  document.documentElement.lang = locale;
  $('language').textContent = tr('日本語', 'English');
  for (const [el, en] of initialText) el.textContent = locale === 'ja' ? strings[el.dataset.t] ?? en : en;
  updatePresetLabels(); render(); if (playing) $('play').textContent = tr('Pause', '一時停止');
  twins.translate(); exhibit.translate(); demo.translate(); updateDetail();
};
$('preset').onchange = () => { fill(preset($('preset').value)); updatePresetLabels(); };
$('presetIdle').onclick = () => { $('preset').value = 'idle'; fill(preset('idle')); updatePresetLabels(); run(); };
form.onsubmit = event => { event.preventDefault(); run(); };
$('sample').oninput = () => { stop(); choose(Number($('sample').value)); };
$('zoom').onchange = () => { zoom = Number($('zoom').value); renderTrace(); };
$('unit').onchange = renderTrace;
$('prev').onclick = () => { stop(); choose(selected - 1); };
$('next').onclick = () => { stop(); choose(selected + 1); };
$('play').onclick = () => {
  if (playing) { stop(); return; }
  if (selected >= Number($('sample').max)) choose(0);
  $('play').textContent = tr('Pause','一時停止');
  playing = setInterval(() => { if (selected >= Number($('sample').max)) stop(); else choose(selected + 1); }, 800);
};
$('firstMiss').onclick = () => {
  stop();
  const match = aligned.findIndex(({a,b}) => a?.missed || b?.missed);
  if (match >= 0) choose(match);
};
$('maxDelay').onclick = () => {
  stop();
  const ranked = aligned.map(({a,b},i) => ({ i,elapsed:Math.max(a?.elapsedUs ?? -1,b?.elapsedUs ?? -1) }))
    .filter(row => row.elapsed >= 0).sort((a,b)=>b.elapsed-a.elapsed);
  if (ranked.length) choose(ranked[0].i);
};
$('import').onclick = () => $('inputFile').click();
$('inputFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  const revision=++importRevision;
  const previous=pair;
  event.target.value='';
  try {
    if (file.size > 15000000) throw new Error('Import limit: 15 MB.');
    const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
    const input=JSON.parse(raw.replace(/^\uFEFF/,''));
    if (input?.schema===CAPSULE_SCHEMA) {
      const verified=await verifyCapsule(input);
      if (revision!==importRevision || pair!==previous) return;
      setPair(verified.pair.a,verified.pair.b,Boolean(verified.pair.b),input.originalText,verified.policy);
      $('capsuleStatus').textContent=tr('Verified SHA-256 · ','SHA-256照合済み · ')+verified.originalSha256;
    } else {
      if (file.size>SOURCE_BYTE_LIMIT) throw new Error('Run data import limit: 5 MB.');
      const data=importRuns(input);
      if (revision!==importRevision || pair!==previous) return;
      setPair(data.a,data.b,Boolean(data.b),raw);
    }
  } catch (error) {
    if (revision!==importRevision || pair!==previous) return;
    failure(error.message); $('capsuleStatus').textContent=error.message;
  }
};
$('json').onclick = () => download('deadline-lens-r3.json', 'application/json;charset=utf-8', original ?? JSON.stringify(pair.b ? pair : pair.a, null, 2));
$('csv').onclick = () => download('deadline-lens-r3.csv', 'text/csv;charset=utf-8', csv(...[pair.a, pair.b].filter(Boolean)));
$('report').onclick = () => download('deadline-lens-report.html', 'text/html;charset=utf-8', buildReport(pair.a, pair.b, locale, lastGate), true);
const candidate = () => $('candidate').value === 'b' && pair.b ? pair.b : pair.a;
function saveBaseline(value) {
  try {
    if (value.status !== 'complete') throw new TypeError(tr('Baseline requires a complete run.','完了した実験を基準に指定してください。'));
    localStorage.setItem('deadline-lens:r3:baseline', JSON.stringify(value));
    baseline = value;
    const message = tr('Baseline saved locally · ', 'ベースラインをこの端末に保存 · ') + value.id;
    $('budget').textContent = message;
    $('guidedStatus').textContent = message;
  } catch {
    const message = tr('Could not store the baseline locally. Download JSON to retain it.', '基準を端末に保存できませんでした。JSONをダウンロードしてください。');
    failure(message); $('guidedStatus').textContent = message;
  }
}
$('baseline').onclick = () => saveBaseline(candidate());
$('guidedRun').onclick = () => { if (form.reportValidity()) run(true); };
$('startJudge').onclick=()=>{
  show('demo'); demo.play(); focusSection('demoTitle');
  if (live.state?.status === 'ready' && !live.state.busy && !live.state.playing) void nativeRun(false, true);
  else if (!runningNative) void openRecorded();
};
$('openLab').onclick=()=>{ show('lab'); focusSection('guidedTitle'); };
$('playArena').onclick=()=>{ if (live.available) location.href='./arena/#relay'; else { show('exhibit'); focusSection('exTitle'); } };
$('detailToggle').onclick=()=>{
  const lab=$('labView'); lab.dataset.level=lab.dataset.level==='basic' ? 'detail':'basic'; updateDetail();
};
$('capsuleLoad').onclick=()=>$('inputFile').click();
$('capsuleSave').onclick=async()=>{
  const revision=pair;
  $('capsuleSave').disabled=true;
  try {
    const cap=await makeCapsule(original??JSON.stringify(pair.b ? pair:pair.a,null,2),sourcePolicy??formPolicy());
    if (revision!==pair) return;
    download('deadline-lens-capsule.json','application/json;charset=utf-8',JSON.stringify(cap,null,2));
    $('capsuleStatus').textContent=tr('Saved SHA-256 · ','保存したSHA-256 · ')+cap.originalSha256;
  } catch (error) { $('capsuleStatus').textContent=error.message; }
  finally { $('capsuleSave').disabled=false; }
};
$('triageGo').onclick=()=>{
  const picked=important[$('triageSelector').value];
  if (!picked) return;
  stop(); choose(aligned.findIndex(sample=>sample.id===picked.id));
  $('triageStatus').textContent='ID '+picked.id+(picked.arm ? ' · '+picked.arm:'')+(picked.value==null ? '' : ' · '+fmt(picked.value)+' ms');
};
$('heatmapRun').onclick=()=>{
  if (runningNative) return;
  try {
    heatSource='model'; heatCells=simulateHeatmap(); renderHeatmap();
    $('heatmapStatus').textContent=tr('16 simulated cells. Select a cell to inspect its A/B evidence.','16条件の模擬計算が完了しました。セルを選ぶとA/Bの根拠を確認できます。');
  } catch(error) { $('heatmapStatus').textContent=error.message; }
};
$('heatmapMetric').onchange=renderHeatmap;
$('guidedTrace').onclick = () => { $('firstMiss').click(); focusSection('microscope'); };
$('guidedDoctor').onclick = () => focusSection('doctorPanel');
$('guidedReport').onclick = () => $('report').click();
$('guidedSave').onclick = () => saveBaseline(pair.b);
$('guidedDownload').onclick = () => download('deadline-lens-baseline.json','application/json',JSON.stringify(pair.b,null,2));
$('guidedGate').onclick = () => { $('candidate').value = 'b'; $('check').click(); focusSection('budget'); };
function formPolicy() {
  const tailFloor = candidate().source === 'educational-simulation' ? 24 : 100;
  const primaryMetric = candidate().instrumentation?.profile === 'periodic' ? 'workP99Us' : 'ipcP99Us';
  return {schema:POLICY_SCHEMA,minimumSamples:1,rules:{
    [primaryMetric]:{max:$('ipcCap').valueAsNumber*1000,minimumSamples:tailFloor},
    wakeP99Us:{max:$('wakeCap').valueAsNumber*1000,minimumSamples:tailFloor},
    elapsedMaxUs:{max:$('maxCap').valueAsNumber*1000},missRate:{max:$('missCap').valueAsNumber/100},
  }};
}
$('exportPolicy').onclick=()=>{
  try {
    const config=formPolicy(), run=candidate();
    qualityGate(run,run,config);
    download('deadline-lens-quality-policy.json','application/json;charset=utf-8',JSON.stringify(config,null,2));
  } catch(error) { failure(error.message); }
};
$('check').onclick = () => {
  try {
    const run=candidate(), gate=qualityGate(baseline??run,run,formPolicy());
    lastGate = gate;
    const label=baseline ? tr('Quality gate','性能品質ゲート') : tr('Hard caps only · no baseline saved','上限のみ · 基準データ未保存');
    const value=(v,unit)=>v==null?'—':unit==='fraction'?(100*v).toFixed(2)+'%':fmt(v)+' ms';
    $('budget').replaceChildren(l('p',label+' · '+gate.decision));
    for (const reason of gate.conditions.reasons) $('budget').append(l('p',reason,'micro'));
    for (const item of gate.checks) $('budget').append(l('p',
      item.name+' · '+(baseline ? value(item.baseline,item.unit)+' → ' : '')+value(item.candidate,item.unit)+' / '+value(item.max,item.unit)+
      ' · '+item.status+' · n='+item.candidateSamples+(item.p99IsObservedMax ? ' · '+tr('p99 = observed max','p99 = 観測最大値') : ''),'micro'));
    failure();
  } catch(error) { failure(error.message); }
};
try {
  const stored = localStorage.getItem('deadline-lens:r3:baseline');
  if (stored) baseline = normalizeRun(JSON.parse(stored));
} catch { /* A damaged or unavailable browser store does not prevent simulations. */ }
for (const [key, range] of Object.entries(LIMITS)) {
  const scale = msFields.includes(key) ? 1000 : 1;
  label[key].min = range[0] / scale; label[key].max = range[1] / scale;
}
const twins = mountTwins($('twinView'), tr, () => pair, preset);
const exhibit = mountExhibit($('exhibitView'), tr, () => show('lab'), () => show('demo'));
const demo = mountDemo($('demoView'), tr, () => pair, () => { show('lab'); $('microscope').scrollIntoView({block:'start'}); }, () => livePair,
  () => $('openSdk').click());
fill(preset('inversion')); updatePresetLabels(); updateDetail(); run();

const initialView = new URLSearchParams(location.search).get('view');
if (initialView === 'demo') void live.detected.then(() => $('startJudge').click());
if (initialView === 'sdk') show('sdk');
if (initialView === 'replay') void live.detected.then(async () => {
  show('lab'); focusSection('guidedTitle');
  try {
    if (live.state?.status !== 'ready') throw new Error(tr('Start the QNX live service before replaying a race.', 'QNXライブサービスを起動してからレースを再生してください。'));
    const recording = JSON.parse(sessionStorage.getItem('deadline-lens:pending-replay'));
    if (!recording?.events?.length) throw new Error(tr('No local race recording for this tab.','このタブにレース記録がありません。'));
    runningNative = true; stopNative = false; updateLiveControls();
    $('nativeStatus').textContent = tr('Replaying the recorded race twice…', '同じレース入力を2条件で再生中…');
    const raw = await live.compare({ periodUs: 10000, deadlineUs: 10000, loadUs: 12000, count: Math.min(240, recording.events.length) }, recording);
    if (raw) { openRaw(raw, true); focusSection('compareTitle'); }
    $('nativeStatus').textContent = raw ? tr('Race replay complete.', 'レース比較が完了しました。') : tr('Replay cancelled.','再生を中止しました。');
  } catch (error) { failure(error.message); }
  finally { runningNative = false; updateLiveControls(); }
});
if (initialView === 'arena') {
  if (['http:', 'https:'].includes(location.protocol)) {
    fetch('./api/status').then(response => response.ok ? response.json() : null).then(state => {
      if (state?.type === 'status') location.replace('./arena/#relay');
      else show('exhibit');
    }).catch(() => show('exhibit'));
  } else show('exhibit');
}

return {};
})();
})();