import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importRuns } from '../src/adapter.mjs';
import { compareRuns, normalizeRun, summary } from '../src/metrics.mjs';
import { diagnose, diagnosePair } from '../src/doctor.mjs';
import { makeCapsule, verifyCapsule } from '../src/capsule.mjs';
import { qualityGate } from '../src/quality.mjs';
import { buildReport } from '../src/report.mjs';
import { technicalRaceSummary } from '../native/ui/game-rules.mjs';

const example = name => JSON.parse(readFileSync(new URL(`../evidence/${name}.json`, import.meta.url), 'utf8'));
const periodic = () => example('sdk-sensor-pair');
const policy = { schema: 'deadline-lens/quality-policy/v1', minimumSamples: 100,
  rules: { elapsedMaxUs: { max: 10000 }, missRate: { max: 0 } } };

test('guest sensor evidence imports with CPU as the sole declared treatment and links missed input IDs', () => {
  const { a,b } = importRuns(periodic());
  const comparison = compareRuns(a,b,'ab');
  assert.equal(comparison.comparable, true);
  assert.equal(comparison.direction, 'worse');
  assert.equal(a.source,'imported-qnx');
  assert.equal(a.samples[0].ipcUs,null);
  assert.deepEqual([comparison.base.misses,comparison.candidate.misses],[0,15]);
  assert.equal(diagnose(a).finding.some(row => row.code === 'missing-values'), false);
  const cause = diagnosePair(a,b).find(row => row.code === 'cpu-treatment');
  assert.equal(b.samples[cause.sampleIds[0]-1].inputId,'input-8');
});

test('external IPC evidence aligns observed send, receive and reply on the guest clock', () => {
  const { a,b } = importRuns(example('sdk-ipc-pair'));
  assert.equal(compareRuns(a,b,'ab').comparable, true);
  assert.equal(a.samples.every(row => row.sendAtUs <= row.receiveAtUs && row.receiveAtUs <= row.replyAtUs),true);
  assert.deepEqual([summary(a).misses,summary(b).misses],[36,0]);
  assert.ok(diagnosePair(a,b).some(row => row.code === 'inheritance'));
});

test('instrumentation rejects mixed units, duplicate and reversed markers, and fake complete records', () => {
  const raw = periodic().a;
  assert.throws(() => importRuns({ ...raw, unit: 'us' }), /metadata/);
  assert.throws(() => importRuns({ ...raw, events: [...raw.events, raw.events[0]] }), /Duplicate/);
  const malformed = structuredClone(raw);
  malformed.events.find(row => row[1] === 'finish')[2] = 0;
  assert.throws(() => importRuns(malformed), /Contradictory/);
  const run = importRuns(raw).a;
  run.samples[0].finishUs = null;
  assert.throws(() => normalizeRun(run), /complete coverage/);
});

test('overflow has unknown outcomes, SDK regression refuses changed conditions, and Capsule preserves raw bytes', async () => {
  const input = periodic(), first = importRuns(input.a).a;
  const limited = { ...input.a, capacity: 3, dropped: 477, events: input.a.events.slice(0, 3) };
  const partial = importRuns(limited).a;
  assert.equal(summary(partial).outcomeCount, 0);
  assert.equal(qualityGate(first,partial,policy).exitCode,4);
  assert.equal(qualityGate(first,importRuns(input.b).a,policy).exitCode,3);
  assert.equal(qualityGate(first,first,policy).exitCode,0);
  const original = JSON.stringify(input) + '\n';
  const capsule = await makeCapsule(original);
  const verified = await verifyCapsule(capsule);
  assert.equal(capsule.originalText,original);
  assert.match(buildReport(verified.pair.a,verified.pair.b,'ja'), /イベント数/);
  await assert.rejects(verifyCapsule({ ...capsule, originalText: original + ' ' }), /SHA-256/);
});

test('technical race input accuracy stays separate from QNX misses and missing timing stays null', () => {
  assert.equal(technicalRaceSummary([]).ipcP95Us,null);
  const metrics = technicalRaceSummary([{ cue:1,offsetUs:-5000,miss:0,ipcUs:200,wakeDelayUs:100,releaseUs:50,doneUs:400 },
    { cue:2,offsetUs:1000,miss:1,ipcUs:800,wakeDelayUs:1000,releaseUs:1000,doneUs:12000 }]);
  assert.equal(metrics.meanOffsetUs,3000);
  assert.equal(metrics.misses,1);
  assert.equal(metrics.elapsedMaxUs,11000);
});
