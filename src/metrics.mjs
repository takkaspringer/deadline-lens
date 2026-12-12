import { settings, LIMITS, SOURCES } from './model.mjs';

export const METRICS = ['elapsedUs', 'wakeUs', 'ipcUs', 'workUs', 'jitterUs', 'transportUs', 'queueWaitUs'];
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
export const QNX_RACE = 'deadline-lens/qnx-race/v1';
export const SDK_CAPTURE = 'deadline-lens/instrumentation/v1';
const NATIVE_SETTINGS = ['periodUs','deadlineUs','loadUs','loadEvery','serviceUs','priorityLow',
  'priorityMid','priorityHigh','timeoutUs','policy','inherit','workloadId','inputSha256'];
const NATIVE_ENV = [...ENV['recorded-qnx'],'qemuConfig'];
const RACE_SETTINGS = NATIVE_SETTINGS.filter(key => !['serviceUs', 'inputSha256'].includes(key));
const RACE_ENV = [...NATIVE_ENV, 'guestBuild'];
const SDK_ENV = ['qnxVersion', 'guestBuild', 'guestArch', 'clockSource', 'target'];
const SDK_SETTINGS = ['workloadId', 'periodUs', 'deadlineUs', 'loadUs', 'timeoutUs', 'policy', 'priorityLow', 'priorityMid', 'priorityHigh', 'count'];
const bounded = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
export const inputKey = row => row.inputId ?? String(row.id);

export function alignInputs(a, b) {
  const entries = new Map(a.samples.map(row => [inputKey(row), { id:inputKey(row), a:row, b:null }]));
  for (const row of b?.samples ?? []) {
    const id = inputKey(row), match = entries.get(id);
    if (match) match.b = row;
    else entries.set(id, { id,a:null,b:row });
  }
  return [...entries.values()];
}

export function normalizeRun(input, { allowLive = false } = {}) {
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

export function statistics(inputs) {
  const list = inputs.filter(n => typeof n === 'number' && Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (!list.length) return { n: 0, mean: null, p50: null, p95: null, p99: null, max: null };
  const q = p => list[Math.ceil(p * list.length) - 1];
  return { n: list.length, mean: list.reduce((a, b) => a + b, 0) / list.length, p50: q(.50),
    p95: q(.95), p99: q(.99), max: list.at(-1) };
}
export function summary(run) {
  const outcomes = run.samples.filter(sample => typeof sample.missed === 'boolean');
  const misses = outcomes.filter(sample => sample.missed).length;
  const timeouts = run.samples.filter(sample => sample.timeout === true).length;
  const metrics = Object.fromEntries(METRICS.map(key => [key, statistics(run.samples.map(sample => sample[key]))]));
  return { count: run.samples.length, outcomeCount: outcomes.length, misses,
    status:run.status ?? 'complete', cancellations:run.samples.filter(s => s.cancelled).length,
    missRate: outcomes.length ? misses / outcomes.length : null, timeouts, metrics,
    maximumQueueDepth: Math.max(0, ...run.samples.map(row => row.queueDepth ?? 0)) };
}

export function comparability(a, b, purpose = 'regression') {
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
export function compareRuns(a, b, purpose = 'regression') {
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

export function budget(run, limits) {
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

