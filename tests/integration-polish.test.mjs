import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPTURE_SCHEMA, importRuns } from '../src/adapter.mjs';
import { alignInputs, compareRuns, budget, summary } from '../src/metrics.mjs';
import { simulatePair } from '../src/model.mjs';
import { diagnosePair } from '../src/doctor.mjs';
import { buildReport, csv } from '../src/report.mjs';
import { recoveryModel, recoverySummary } from '../src/recovery.mjs';
import { recordScore, leaderBoard } from '../src/exhibit.mjs';

// Synthetic validator fixtures. These objects test the declared capture protocol only.
function capture(inherit, rows) {
  return { schema:CAPTURE_SCHEMA, experimentId:inherit ? 'fixture-b' : 'fixture-a',
    source:'recorded-qnx', clock:'guest-monotonic', unit:'ms', status:'complete',
    environment:{qnxVersion:'8.0.0',emulator:'QEMU fixture',guestArch:'x86_64',vcpus:1,
      clockSource:'CLOCK_MONOTONIC',qemuConfig:'fixture-qemu-cfg',extraPrivateField:'not retained'},
    conditions:{periodUs:20000,deadlineUs:10000,loadUs:12000,loadEvery:1,serviceUs:400,
      priorityLow:70,priorityMid:71,priorityHigh:72,timeoutUs:32000,policy:'FIFO',inherit,
      workloadId:'fixture-control',inputSha256:'e'.repeat(64),count:rows.length}, rows };
}
function input(id, release, wake, ipc) {
  return { inputId:id, stamps:{release,deadline:release+10,wakeAt:release+wake,sendAt:release+wake,
    replyAt:release+wake+ipc},durations:{wake,ipc,work:.4,jitter:0} };
}
test('capture adapts explicit clocks and units, keeps lineage and redacts unknown data', () => {
  const source=capture(false,[input('relay-1',10,0,12.5)]);
  const run=importRuns(source).a;
  assert.equal(run.samples[0].ipcUs,12500);
  assert.equal(run.samples[0].elapsedUs,12500);
  assert.equal(run.samples[0].missed,true);
  assert.equal(run.samples[0].inputId,'relay-1');
  assert.equal(run.environment.extraPrivateField,undefined);
  assert.deepEqual(importRuns(run).a,run);
  const ns=structuredClone(source); ns.unit='ns';
  ns.rows[0].stamps=Object.fromEntries(Object.entries(ns.rows[0].stamps).map(([key,value])=>[key,value*1e6]));
  ns.rows[0].durations=Object.fromEntries(Object.entries(ns.rows[0].durations).map(([key,value])=>[key,value*1e6]));
  assert.equal(importRuns(ns).a.samples[0].elapsedUs,12500);
});
test('alignment uses external IDs when rows reorder or one side is missing', () => {
  const a=capture(false,[input('one',0,0,12),input('two',20,0,12)]);
  const b=capture(true,[input('two',120,0,1),input('one',100,0,1)]);
  const normalized=importRuns({a,b});
  assert.deepEqual(alignInputs(normalized.a,normalized.b).map(({id,a,b})=>[id,a.id,b.id]),[['one',1,2],['two',2,1]]);
  assert.equal(compareRuns(normalized.a,normalized.b,'ab').comparable,true);
  b.rows.pop(); b.conditions.count=1;
  const incomplete=importRuns({a,b});
  assert.equal(alignInputs(incomplete.a,incomplete.b)[0].b,null);
  assert.equal(compareRuns(incomplete.a,incomplete.b,'ab').comparable,false);
});
test('invalid capture sources, duplicates, clocks, timing contradictions and versions fail', () => {
  const base=capture(false,[input('a',0,0,12)]);
  for (const patch of [{source:'live-qnx'},{schema:CAPTURE_SCHEMA+'/v2'},{unit:'ticks'},
    {clock:'host-monotonic'}, {startedAt:'2026-12-11'}, {rows:[null]}]) {
    assert.throws(()=>importRuns({...base,...patch}));
  }
  const bad=structuredClone(base);
  bad.rows[0].durations.ipc=5;
  assert.throws(()=>importRuns(bad),/contradicts/);
  bad.rows=[input('1',0,0,12),input(1,20,0,12)]; bad.conditions.count=2;
  assert.throws(()=>importRuns(bad),/duplicate/);
});
test('cancelled captures retain unknown outcomes and cannot meet a budget', () => {
  const base=capture(false,[{inputId:'a',cancelled:true,stamps:{release:0,deadline:10}}]);
  base.status='cancelled'; base.conditions.count=24;
  const run=importRuns(base).a;
  assert.equal(run.samples[0].missed,null);
  assert.equal(summary(run).cancellations,1);
  assert.equal(budget(run,{missRate:0}).status,'insufficient-data');
  assert.throws(()=>importRuns({...base,rows:[{...base.rows[0],missed:false}]}),/cancelled/);
  assert.equal(importRuns({...base,rows:[]}).a.samples.length,0);
});
test('matched residual wake diagnosis cites missed input rather than global wake alone', () => {
  const data=importRuns({a:capture(false,[input('relay-1',0,9,12)]),
    b:capture(true,[input('relay-1',50,9.85,.4)])});
  const flags=diagnosePair(data.a,data.b);
  assert.deepEqual(flags.map(f=>f.code),['inheritance','residual','residual-wake']);
  assert.deepEqual(flags.at(-1).sampleIds,[1]);
  assert.equal(flags.at(-1).observation.maxWakeUs,9850);
});
test('p95 budget and the localized report preserve coverage and data sources', () => {
  const {a,b}=importRuns(simulatePair({}));
  assert.equal(budget(b,{ipcP95Us:500,wakeP95Us:10}).status,'pass');
  assert.equal(budget(a,{ipcP95Us:500}).status,'over-budget');
  assert.match(buildReport(a,b,'ja'),/@page\{size:A4/);
  assert.match(buildReport(a,b,'en'),/SIMULATION/);
  assert.match(csv(a),/input_id,run_status,cancelled/);
});
test('recovery trace is bounded, incomplete prefixes cannot claim recovery', () => {
  const run=recoveryModel();
  assert.equal(run.source,'educational-simulation');
  assert.equal(run.summary.recoveryUs,42000);
  assert.equal(recoverySummary(run.events.slice(0,3)).recoveryUs,null);
  assert.throws(()=>recoverySummary([...run.events,{kind:'extra',atUs:200000}]),/Invalid/);
  assert.throws(()=>recoverySummary([{kind:'healthy-reply',atUs:-1}]),/Invalid/);
});
test('ranking keeps browser and QNX scorer partitions apart', () => {
  const config={seconds:30,mode:'solo',level:'beginner',resultsSeconds:4};
  let rows=recordScore([],{score:200,rank:'A',config},'2026-12-11');
  rows=recordScore(rows,{score:999,rank:'S',scoreMethod:'qnx-v1',config},'2026-12-11');
  assert.deepEqual(leaderBoard(rows,config,'2026-12-11').map(hit=>hit.score),[200]);
  assert.deepEqual(leaderBoard(rows,config,'2026-12-11','qnx-v1').map(hit=>hit.score),[999]);
});

