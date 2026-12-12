import { normalizeRun, QNX_RACE, SDK_CAPTURE } from './metrics.mjs';
import { readQnxRace } from './qnx-race.mjs';
import { readInstrumentation } from './instrumentation.mjs';

export const CAPTURE_SCHEMA = 'deadline-lens/qnx-capture/v1';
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

export function importRuns(input) {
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

