import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, PRESETS, preset, settings, simulatePair } from '../src/model.mjs';
import { normalizeRun, statistics, summary, compareRuns, budget } from '../src/metrics.mjs';
import { diagnose, diagnosePair, doctorText } from '../src/doctor.mjs';
import { buildReport, csv, escapeHtml } from '../src/report.mjs';
import { makeGame, hitGame, tickGame, resultFor, recordScore, leaderBoard, localDay } from '../src/exhibit.mjs';
import { MotionGate, mapInput } from '../src/controller.mjs';

const now = () => '2026-12-11T09:00:00.000Z';
const pair = (overrides = {}) => {
  const {a,b} = simulatePair(overrides, now);
  return [normalizeRun(a),normalizeRun(b)];
};
test('same seed and settings produce reproducible model experiments', () => {
  assert.deepEqual(simulatePair(DEFAULTS, now),simulatePair(DEFAULTS, now));
  assert.notDeepEqual(simulatePair({seed:9},now).a.samples,simulatePair(DEFAULTS,now).a.samples);
});
test('default and no-load controls isolate priority inheritance', () => {
  const [a,b] = pair();
  assert.equal(compareRuns(a,b,'ab').direction,'improved');
  assert.equal(summary(a).misses,24); assert.equal(summary(b).misses,0);
  const [idleA,idleB] = pair(preset('idle'));
  assert.equal(compareRuns(idleA,idleB,'ab').direction,'unchanged');
  assert.equal(summary(idleA).misses,0);
});
test('every bounded preset normalizes its output and maintains aligned releases', () => {
  for (const profile of PRESETS) {
    const [a,b] = pair(preset(profile.id));
    assert.equal(compareRuns(a,b,'ab').comparable,true,profile.id);
    assert.equal(a.samples.length,b.samples.length,profile.id);
    assert.equal(a.source,'educational-simulation');
  }
});
test('fault scenarios log drops, duplicates, out-of-order arrivals and RR mode', () => {
  const [a] = pair(preset('recovery'));
  assert.equal(summary(a).timeouts,6);
  for (const [fault,event] of [['duplicate','duplicate-ignored'],['reorder','out-of-order']]) {
    const [run] = pair({fault,delayUs:25000,policy:'RR'});
    assert.ok(run.samples.some(row => row.events.some(trace => trace.kind === event)),event);
  }
});
test('bounds and bad input fail closed', () => {
  for (const input of [{seed:-1},{serviceUs:1},{count:241},{periodUs:1000000,count:240},{loadUs:40000},
    {priorityMid:12},{timeoutUs:500},{policy:'other'},{unexpected:10}]) assert.throws(() => settings(input));
  assert.throws(() => settings(null));
});
test('nearest-rank quantiles preserve zero and missing semantics', () => {
  assert.deepEqual(statistics([null,Infinity,-1,3,0,4,2]),{n:4,mean:2.25,p50:2,p95:4,p99:4,max:4});
  assert.equal(statistics([]).p99,null);
  assert.equal(statistics(Array.from({length:100},(_,i)=>i+1)).p99,99);
});
test('normalization rejects invented live provenance and mixed clocks', () => {
  const [run] = pair();
  assert.throws(() => normalizeRun({...run,source:'live-qnx',clock:'guest-monotonic'}),/trusted/);
  assert.throws(() => normalizeRun({...run,clock:'guest-monotonic'}),/clock/);
  const forged = structuredClone(run);
  forged.samples[0].events[0].clock = 'guest-monotonic';
  assert.throws(() => normalizeRun(forged),/mixed-clock/);
});
test('milliseconds convert explicitly and inconsistent measurements fail', () => {
  const fixture = { schema:'deadline-lens/r3-run/v1', id:'recorded-fixture', source:'recorded-qnx',
    unit:'ms',clock:'guest-monotonic', environment:{hostName:'ignore'}, settings:{count:1},
    samples:[{id:1,releaseUs:1,deadlineUs:10,replyAtUs:1.25,elapsedUs:.25,missed:false,queueDepth:2}] };
  const run = normalizeRun(fixture);
  assert.equal(run.samples[0].elapsedUs,250); assert.equal(run.samples[0].queueDepth,2);
  assert.deepEqual(run.environment,{});
  assert.throws(() => normalizeRun({...fixture,samples:[{...fixture.samples[0],elapsedUs:.26}]}),/contradicts/);
  assert.throws(() => normalizeRun({...fixture,samples:[{id:1,elapsedUs:.0001}]}),/Sub-microsecond/);
  assert.throws(() => normalizeRun({...fixture,settings:{count:2},samples:[{id:1},{id:1}]}),/duplicate/);
  assert.throws(() => normalizeRun({...fixture,samples:[{id:1,elapsedUs:NaN}]}),/Invalid/);
});
test('doctor separates observations and suggestions and identifies residual causes', () => {
  const [a,b] = pair();
  assert.ok(diagnose(a).finding.some(x => x.code === 'ipc' && x.observation.p99Us >= 10000));
  assert.ok(diagnosePair(a,b).some(x => x.code === 'inheritance'));
  assert.ok(diagnose(b).finding.some(x => x.code === 'small-tail'));
  assert.ok(doctorText('inheritance','ja').next.includes('対照'));
  const [drop] = pair(preset('recovery'));
  assert.ok(diagnose(drop).finding.some(x=>x.code==='timeout'));
  const [crowded] = pair(preset('bursty'));
  assert.ok(diagnose(crowded).finding.some(x=>x.code==='queue'));
});
test('A/B or regression refuses other seeds, inputs, missing metadata and mode mismatch', () => {
  const [a,b] = pair();
  const [,different] = pair({seed:10});
  assert.equal(compareRuns(a,different,'ab').direction,'not-comparable');
  assert.equal(compareRuns(a,b).direction,'not-comparable');
  assert.equal(compareRuns(b,structuredClone(b)).direction,'unchanged');
  const shifted = structuredClone(b);
  shifted.samples[1].releaseUs += 1;
  assert.ok(compareRuns(b,shifted).reasons.includes('Input schedule'));
  const missing = structuredClone(b);
  delete missing.environment.model;
  assert.equal(compareRuns(b,missing).direction,'not-comparable');
});
test('budget distinguishes passing, over-budget, and censored data', () => {
  const [a,b] = pair();
  assert.equal(budget(a,{missRate:0}).status,'over-budget');
  assert.equal(budget(b,{missRate:0,ipcP99Us:2000}).status,'pass');
  assert.equal(budget(b,{ipcP99Us:2000}).checks[0].tailCaution,true);
  assert.equal(budget(pair(preset('recovery'))[1],{ipcP99Us:2000}).status,'insufficient-data');
  assert.throws(() => budget(b,{missRate:10}),/Invalid budget/);
});
test('report and CSV carry labels, evidence and escaped markup', () => {
  const [a,b] = pair();
  const report = buildReport(a,b,'ja');
  assert.match(report,/lang="ja"/); assert.match(report,/SIMULATION/);
  assert.match(buildReport(a,b),/inheritance/i);
  assert.equal(escapeHtml('<script>&'), '&lt;script&gt;&amp;');
  const table = csv(a,b).trim().split(/\r?\n/);
  assert.match(table[0],/source/); assert.match(table[1],/educational-simulation/);
  assert.equal(table.length,49);
});
const gameConfig = {seconds:30,mode:'relay',level:'beginner',resultsSeconds:3};
test('exhibition uses a three-second clock and accepts exactly one correct-player hit per cue', () => {
  const game = makeGame(gameConfig, 100);
  assert.equal(tickGame(game,3099),'countdown');
  assert.equal(hitGame(game,3099,1).grade,'ignored');
  for (const cue of game.cues) {
    const at = game.start + cue.time;
    assert.equal(hitGame(game,at,3-cue.player).grade,'ignored');
    assert.equal(hitGame(game,at,cue.player).grade,'perfect');
    assert.equal(hitGame(game,at+1,cue.player).grade,'ignored');
  }
  assert.equal(tickGame(game,33099),'playing');
  assert.equal(tickGame(game,33100),'finish');
  assert.equal(resultFor(game).rank,'S'); assert.equal(resultFor(game).bestCombo,game.cues.length);
});
test('60-second solo uses same local clock while difficulty changes cue intervals and accuracy window', () => {
  const hard = makeGame({...gameConfig,mode:'solo',seconds:60,level:'advanced'},0);
  const easy = makeGame({...gameConfig,mode:'solo',seconds:60},0);
  assert.ok(hard.cues.length > easy.cues.length);
  assert.equal(hitGame(hard,hard.start+hard.cues[0].time+200,1).grade,'ignored');
  assert.equal(hitGame(easy,easy.start+easy.cues[0].time+200,1).grade,'good');
  tickGame(hard,63000); assert.equal(resultFor(hard).rank,'D');
});
test('anonymous rankings respect date, duration, mode, difficulty and stable tie order', () => {
  const day = localDay(new Date(2026,11,11,23,57));
  const result = {score:500,rank:'B',config:gameConfig};
  let rows = recordScore([],result,day);
  rows = recordScore(rows,{...result,score:800},day);
  rows = recordScore(rows,{...result,config:{...gameConfig,seconds:60}},day);
  assert.deepEqual(leaderBoard(rows,gameConfig,day).map(x=>x.player),[2,1]);
  assert.deepEqual(leaderBoard(rows,gameConfig,'2026-12-12'),[]);
});
test('motion accepts a light swing after rest and suppresses noise, threshold chatter, and sustained swings', () => {
  const gate = new MotionGate();
  let at = 0;
  const sample = (az,gx,connected=true) => gate.push({tMs:at+=20,ax:0,ay:0,az,gx,gy:0,gz:0,connected});
  for (let i=0;i<45;i++) assert.equal(sample(1+(i%2)*.03,3).hit,false);
  for (let i=0;i<15;i++) assert.equal(sample(1.13,61).hit,false);
  assert.equal(Array.from({length:10},()=>sample(1.21,87)).filter(x=>x.hit).length,1);
  assert.equal(Array.from({length:44},()=>sample(1.6,135)).filter(x=>x.hit).length,0);
  for (let i=0;i<35;i++) sample(1,0);
  assert.equal(Array.from({length:14},()=>sample(1.24,94)).filter(x=>x.hit).length,1);
  assert.equal(sample(1,0,false).state,'disconnected');
  assert.equal(sample(1.8,200).hit,false);
  assert.throws(() => sample(Infinity,0),/Invalid/);
});
test('controller adapters enforce player, source and local clock', () => {
  assert.deepEqual(mapInput({source:'sensor-simulation',player:2,clock:'host-monotonic',at:10}),
    {kind:'press',action:'L',source:'sensor-simulation',player:2,clock:'host-monotonic',at:10});
  assert.throws(()=>mapInput({source:'hid',player:1,clock:'guest-monotonic',at:10}),/Invalid/);
});
