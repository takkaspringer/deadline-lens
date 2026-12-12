import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { importRuns } from '../src/adapter.mjs';
import { compareRuns, statistics } from '../src/metrics.mjs';
import { analysisFor } from '../src/evidence.mjs';
import { makeCapsule, verifyCapsule } from '../src/capsule.mjs';
import { gateJUnit, qualityGate } from '../src/quality.mjs';
import { buildReport, csv } from '../src/report.mjs';

const [inputArg, outputArg] = process.argv.slice(2);
if (!inputArg || !outputArg) throw new Error('Provide SDK guest capture and analysis output directories.');
const input = resolve(inputArg), output = resolve(outputArg);
await mkdir(output, { recursive: true });
const readText = name => readFile(join(input, `${name}.json`), 'utf8');
const read = async name => JSON.parse(await readText(name));
const save = (name, data) => writeFile(join(output, name), typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
const policy = { schema: 'deadline-lens/quality-policy/v1', minimumSamples: 100, rules: {
  workP99Us: { max: 10000, absoluteTolerance: 2000 }, elapsedMaxUs: { max: 10000 }, missRate: { max: 0 },
} };
await save('sdk-periodic-policy.json', policy);
for (const [tag, arms] of Object.entries({ 'sdk-sensor-pair': ['sensor-idle-a', 'sensor-load-b'],
  'sdk-sensor-reverse': ['sensor-load-a', 'sensor-idle-b'], 'sdk-ipc-pair': ['ipc-fixed', 'ipc-inherit'] })) {
  const original = '{"a":' + await readText(arms[0]) + ',"b":' + await readText(arms[1]) + '}\n';
  const pair = importRuns(JSON.parse(original));
  const comparison = compareRuns(pair.a,pair.b,'ab');
  assert.equal(comparison.comparable, true, comparison.reasons.join(', '));
  assert.equal(comparison.insufficient,false);
  assert.equal(pair.a.instrumentation.dropped + pair.b.instrumentation.dropped, 0);
  const capsule = await makeCapsule(original);
  assert.deepEqual((await verifyCapsule(capsule)).pair, pair);
  await assert.rejects(verifyCapsule({ ...capsule, originalText: capsule.originalText + ' ' }), /SHA-256/);
  await Promise.all([save(`${tag}.json`, original), save(`${tag}-analysis.json`, analysisFor(pair)),
    save(`${tag}.csv`, csv(pair.a, pair.b)), save(`${tag}-capsule.json`, capsule),
    ...['en', 'ja'].map(lang => save(`${tag}-report-${lang}.html`, buildReport(pair.a, pair.b, lang)))]);
  console.log(tag, comparison.base.misses, '→', comparison.candidate.misses, comparison.direction);
}
const fixed = importRuns(await read('sensor-idle-a')).a, repeat = importRuns(await read('sensor-idle-b')).a;
const gate = qualityGate(fixed, repeat, policy);
assert.ok([0,2].includes(gate.exitCode));
assert.equal(qualityGate(fixed, importRuns(await read('sensor-load-b')).a, policy).exitCode, 3);
const overflow = importRuns(await read('cpp-overflow')).a;
assert.equal(overflow.status, 'partial');
assert.equal(overflow.instrumentation.dropped, 1);
assert.equal(qualityGate(overflow, overflow, policy).exitCode, 4);
await Promise.all([save('sdk-gate.json',gate), save('sdk-gate.xml',gateJUnit(gate)), save('sdk-baseline.json',fixed),
  save('sdk-candidate.json',repeat), save('sdk-regression-report-en.html',buildReport(repeat,null,'en',gate)),
  save('sdk-regression-report-ja.html',buildReport(repeat,null,'ja',gate))]);
const overhead = [];
for (const suffix of ['off-a','on-b','on-a','off-b']) {
  const name = 'overhead-' + suffix;
  const raw = await read(name + '-stats');
  const { samples, ...meta } = raw;
  assert.equal(samples.length,512);
  assert.equal(meta.events, meta.recording ? 1024 : 0);
  assert.equal(meta.dropped, 0);
  overhead.push({ ...meta, statisticsNs: statistics(samples), misses: samples.filter(n => n > meta.deadlineNs).length,
    exportedBytes: meta.recording ? Buffer.byteLength(await readText(name)) : 0 });
}
await save('sdk-overhead-summary.json', { environment: await read('environment'), order: ['off','on','on','off'], overhead,
  scope: 'Two in-memory markers per filter step. Export excluded from measured interval. Nearest-rank; QEMU observation.' });
for (const name of ['environment', 'sensor-idle-a','sensor-load-b','sensor-load-a','sensor-idle-b','ipc-fixed','ipc-inherit',
  'cpp-overflow','overhead-off-a-stats','overhead-on-b-stats','overhead-on-a-stats','overhead-off-b-stats','overhead-on-b','overhead-on-a']) {
  await copyFile(join(input, `${name}.json`), join(output, `${name}.json`));
}
