import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { importRuns } from '../src/adapter.mjs';
import { comparability } from '../src/metrics.mjs';
import { qualityGate, gateText, gateJUnit, POLICY_SCHEMA } from '../src/quality.mjs';
import { makeCapsule, verifyCapsule, sha256Text } from '../src/capsule.mjs';
import { heatmapCell, simulateHeatmap } from '../src/heatmap.mjs';
import { pickSamples } from '../src/triage.mjs';
import { makeGame,recordScore,resultFor,tickGame } from '../src/exhibit.mjs';

const load=name=>JSON.parse(readFileSync(new URL('../ci/'+name,import.meta.url),'utf8'));
const fixture=name=>importRuns(load('fixtures/'+name+'.json')).a;
const policy=load('policy.json');
const root=fileURLToPath(new URL('../',import.meta.url));
const cli=(...args)=>spawnSync(process.execPath,['tools/cli.mjs',...args],{cwd:root,encoding:'utf8',maxBuffer:4_000_000});
test('quality gate policies handle p50, p95, p99, limits and readable outputs',()=>{
  const base=fixture('baseline'), okay=fixture('pass'), degraded=fixture('fail');
  const pass=qualityGate(base,okay,policy), failed=qualityGate(base,degraded,policy);
  assert.equal(pass.exitCode,0); assert.equal(failed.exitCode,2);
  assert.equal(failed.checks.find(x=>x.name==='ipcP50Us').driftExceeded,true);
  assert.equal(failed.checks.find(x=>x.name==='ipcP95Us').capExceeded,true);
  assert.equal(pass.checks.find(x=>x.name==='ipcP99Us').p99IsObservedMax,true);
  assert.match(gateText(pass),/baseline .*candidate .*samples|n=24\/24/);
  assert.match(gateJUnit(failed),/<failure /);
  assert.equal(qualityGate(degraded,base,policy).checks.find(x=>x.name==='ipcP95Us').trend,'improved');
});
test('quality gate tolerates exact boundaries without relaxing hard caps',()=>{
  const a=fixture('baseline'), b=fixture('fail');
  const config={schema:POLICY_SCHEMA,rules:{ipcP95Us:{absoluteTolerance:3000,max:9999}}};
  const equal=qualityGate(a,b,config).checks[0];
  assert.equal(equal.status,'pass'); assert.equal(equal.change,3000);
  config.rules.ipcP95Us.max=equal.candidate-1;
  const cap=qualityGate(a,b,config).checks[0];
  assert.equal(cap.status,'fail'); assert.equal(cap.driftExceeded,false);
});
test('a missing observation or default p99 floor cannot pass; incompatible comparisons return exit 3',()=>{
  const a=fixture('baseline'), b=fixture('pass');
  const config={schema:POLICY_SCHEMA,rules:{ipcP99Us:{max:9000}}};
  assert.equal(qualityGate(a,b,config).exitCode,4);
  assert.equal(qualityGate(a,fixture('incompatible'),config).exitCode,3);
  b.samples[0].ipcUs=null;
  assert.equal(qualityGate(a,b,policy).exitCode,4);
  assert.throws(()=>qualityGate(a,b,{...policy,rules:{typo:{max:1}}}),/Invalid quality rule/);
});
test('capsule round-trips original UTF-8 including BOM and checks both artifacts',async()=>{
  const raw='\uFEFF'+JSON.stringify(fixture('baseline'),null,2)+'\r\n';
  const cap=await makeCapsule(raw,policy);
  const verified=await verifyCapsule(JSON.parse(JSON.stringify(cap)));
  assert.equal(verified.originalSha256,await sha256Text(raw));
  assert.equal(verified.pair.a.id,'fixture-baseline');
  assert.equal(verified.withinCapsuleBudget.result.exitCode,0);
  await assert.rejects(verifyCapsule({...cap,originalText:raw+' '}),/original SHA/);
  await assert.rejects(verifyCapsule({...cap,analysis:{}}),/manifest SHA/);
  await assert.rejects(verifyCapsule({...cap,schema:'deadline-lens/experiment-capsule/v2'}),/Unknown/);
  await assert.rejects(verifyCapsule({...cap,meta:undefined}),/manifest SHA|provenance/);
});
test('capsule ingestion rejects unsupported units, duplicate IDs, nonfinite timing and live claims',async()=>{
  const a=fixture('baseline');
  for (const patch of [{unit:'cycles'},{source:'live-qnx'},{samples:[{...a.samples[0],ipcUs:'∞'}],settings:{...a.settings,count:1}},
    {samples:[a.samples[0],a.samples[0]],settings:{...a.settings,count:2}}]) {
    await assert.rejects(makeCapsule(JSON.stringify({...a,...patch})));
  }
});
test('heatmap evaluates each allowed cell under matched simulation conditions',()=>{
  const heat=simulateHeatmap();
  assert.equal(heat.size,16);
  for(const cell of heat.values()) {
    assert.equal(cell.source,'educational-simulation');
    assert.equal(comparability(cell.pair.a,cell.pair.b,'ab').comparable,true);
    assert.equal(cell.a.count,24); assert.equal(cell.b.count,24);
  }
  assert.equal(heat.get('10000:12000').a.missRate,1);
  assert.equal(heat.get('10000:12000').b.missRate,0);
  assert.throws(()=>heatmapCell(9000,10000),/bounded/);
});
test('triage follows external input IDs, exposes negative results, and withholds mismatched deltas',()=>{
  const a=fixture('pass'), b=fixture('fail');
  a.settings.inherit=false;
  b.samples.reverse();
  const earliest=pickSamples(a,b);
  assert.equal(earliest.worsened.value,3000);
  assert.equal(earliest.worsened.id,a.samples[0].inputId);
  b.samples[0].ipcUs=null;
  assert.equal(pickSamples(a,b).missing.id,b.samples[0].inputId);
  b.settings.loadUs--;
  assert.equal(pickSamples(a,b).worsened,null);
  const cell=heatmapCell(12000,10000).pair;
  assert.equal(pickSamples(cell.a,cell.b).firstMiss.id,'1');
  assert.ok(pickSamples(cell.a,cell.b).maxOverrun.value>0);
});
test('practice uses the existing input path without changing ranked scores',()=>{
  const game=makeGame({seconds:30,mode:'practice',level:'beginner',resultsSeconds:4},0);
  assert.ok(game.cues.length>0); assert.ok(game.cues.every(x=>x.player===1));
  tickGame(game,33000);
  assert.deepEqual(recordScore([{score:65}],resultFor(game),'2026-12-11'),[{score:65}]);
});
test('gate CLI returns a readable JUnit failure and refuses invalid options',()=>{
  const args=['gate','ci/fixtures/baseline.json','ci/fixtures/fail.json','--policy','ci/policy.json'];
  const failure=cli(...args,'--format','junit');
  assert.equal(failure.status,2,failure.stderr); assert.match(failure.stdout,/<testsuite[^>]*failures="3"/);
  assert.equal(cli(...args,'--case','x').status,1);
});

