import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { importRuns } from '../src/adapter.mjs';
import { compareRuns } from '../src/metrics.mjs';
import { makeCapsule, verifyCapsule } from '../src/capsule.mjs';
import { qualityGate, gateJUnit, gateText } from '../src/quality.mjs';
import { buildReport } from '../src/report.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:4170';
const folder = new URL('../.local-build/qnx-verification/', import.meta.url);
await mkdir(folder, { recursive: true });
const jsonText = value => JSON.stringify(value, null, 2) + '\n';
const save = (name, data) => writeFile(new URL(name, folder), typeof data === 'string' ? data : jsonText(data));
async function request(path, data, expected = 200) {
  const response = await fetch(base + '/api/' + path, { signal: AbortSignal.timeout(7000),
    ...(data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) });
  const result = await response.json();
  assert.equal(response.status, expected, result?.error);
  return result;
}
async function until(read, timeout = 30_000) {
  const start = performance.now();
  let result;
  do {
    result = await read();
    if (result) return result;
    await delay(180);
  } while (performance.now() - start < timeout);
  throw new Error('Timed out waiting for the live service');
}
async function compare(name, settings) {
  const { operationId } = await request('compare', { settings }, 202);
  const raw = await until(async () => {
    const status = await request('status');
    assert.notEqual(status.status, 'disconnected', status.error);
    return request('result?operation=' + operationId);
  }, 45_000);
  const pair = importRuns(raw), comparison = compareRuns(pair.a, pair.b, 'ab');
  assert.equal(comparison.comparable, true, comparison.reasons.join(', '));
  assert.equal(comparison.base.count, settings.count);
  assert.equal(comparison.candidate.count, settings.count);
  assert.ok(raw.runs.fixed.every(row => row.priority === 10));
  assert.ok(raw.runs.inherit.every(row => row.priority === 12));
  const csvResponse = await fetch(base + '/api/compare.csv');
  assert.equal(csvResponse.status, 200);
  const csv = await csvResponse.text();
  assert.equal(csv.trimEnd().split('\n').length, settings.count * 2 + 1);
  await save(name + '.csv', csv);
  await save(name + '.json', raw);
  console.log(name, `${comparison.base.misses}/${comparison.base.count} → ${comparison.candidate.misses}/${comparison.candidate.count}`,
    'IPC p99 µs', comparison.base.metrics.ipcUs.p99, '→', comparison.candidate.metrics.ipcUs.p99);
  return { raw, pair, comparison };
}

const status = await until(async () => {
  const state = await request('status');
  if (state.status === 'disconnected') throw new Error(state.error);
  return state.status === 'ready' && state;
});
assert.equal(status.guest.release, '8.0.0');
assert.equal(status.guest.clockCyclesAdvancing, true);
assert.equal(status.guest.instrumentedKernel, true);
await save('qnx-guest.json', status.guest);
console.log('QNX guest capabilities:', status.guest.release, status.guest.machine, status.guest.traceVersion);
const main = await compare('fixed-first-120', { count: 120, loadUs: 12000 });
const repeat = await compare('inherit-first-120', { count: 120, loadUs: 12000, order: 'inherit-first' });
const idle = await compare('idle-control-120', { count: 120, loadUs: 0 });

const policy = { schema: 'deadline-lens/quality-policy/v1', minimumSamples: 100, rules: {
  ipcP50Us: { max: 1000, absoluteTolerance: 500 }, ipcP95Us: { max: 2000, absoluteTolerance: 1000 },
  ipcP99Us: { max: 3000, absoluteTolerance: 1500 }, elapsedMaxUs: { max: 10000 }, missRate: { max: 0 },
} };
const gate = qualityGate(main.pair.b, repeat.pair.b, policy);
assert.ok(['pass', 'fail'].includes(gate.decision), JSON.stringify(gate.conditions));
assert.equal(qualityGate(main.pair.b, idle.pair.b, policy).exitCode, 3);
const capsule = await makeCapsule(jsonText(main.raw), policy);
const restored = await verifyCapsule(capsule);
assert.deepEqual(restored.pair, main.pair);
await assert.rejects(verifyCapsule({ ...capsule, originalText: capsule.originalText + ' ' }), /SHA-256/);
await Promise.all([
  save('qnx-policy.json', policy), save('qnx-baseline.json', main.pair.b), save('qnx-candidate.json', repeat.pair.b),
  save('qnx-gate.json', gate), save('qnx-gate.txt', gateText(gate)), save('qnx-gate.xml', gateJUnit(gate)),
  save('qnx-capsule.json', capsule), ...['en', 'ja'].map(lang => save(`qnx-report-${lang}.html`, buildReport(main.pair.a, main.pair.b, lang))),
]);
console.log(`Quality gate exit ${gate.exitCode}. Verified original SHA-256 ${capsule.originalSha256}`);

for (const deadlineUs of [8000, 10000, 15000]) {
  for (const loadUs of [0, 12000]) {
    await compare(`heatmap-${deadlineUs}-${loadUs}`, { periodUs: 10000, deadlineUs, loadUs, count: 24,
      order: loadUs ? 'inherit-first' : 'fixed-first' });
  }
}
const recovery = await request('recovery', {});
assert.equal(recovery.summary.complete, true);
assert.ok(recovery.summary.recoveryUs >= 0);
await save('qnx-recovery.json', recovery);
console.log('Recovery µs:', recovery.summary.recoveryUs);
const job = await request('compare', { settings: { count: 240, periodUs: 100000, loadUs: 20000 } }, 202);
await request('compare/cancel', { operationId: 'stale' }, 409);
await request('compare/cancel', { operationId: job.operationId }, 202);
await until(async () => {
  const state = await request('status').catch(error => {
    if (error.cause?.code === 'ECONNRESET') return null;
    throw error;
  });
  if (!state) return false;
  return state.status === 'ready' && !state.busy;
});
await compare('after-reconnect', { count: 3, periodUs: 10000, loadUs: 0 });
