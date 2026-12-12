import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { importRuns } from '../src/adapter.mjs';
import { compareRuns, statistics } from '../src/metrics.mjs';
import { recoverySummary } from '../src/recovery.mjs';
import { technicalRaceSummary } from '../native/ui/game-rules.mjs';

const host = process.argv[2] ?? 'http://127.0.0.1:4197';
const directory = new URL('../.local-build/rc2-live/', import.meta.url);
await mkdir(directory,{recursive:true});
const save = (name, value) => writeFile(new URL(name,directory),JSON.stringify(value,null,2)+'\n');
async function request(path, data, expected=200) {
  const response = await fetch(host + '/api/' + path, { signal:AbortSignal.timeout(9000),
    ...(data === undefined ? {} : { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data) }) });
  const value = await response.json();
  assert.equal(response.status,expected,value?.error);
  return value;
}
async function until(read) {
  for (let attempts=0; attempts<150; attempts++) {
    const result = await read();
    if (result) return result;
    await delay(200);
  }
  throw new Error('Timed out waiting for the RC2 guest');
}
const guest = await until(async () => {
  const state = await request('status');
  if (state.status === 'disconnected') throw new Error(state.error);
  return state.status === 'ready' && state.guest;
});
assert.equal(guest.release,'8.0.0');
const results = [];
for (let i=0; i<5; i++) {
  try {
    const trace = await request('recovery',{});
    assert.deepEqual(recoverySummary(trace.events), trace.summary);
    assert.equal(trace.events[1].kind,'stall-entered');
    assert.equal(trace.summary.complete,true);
    results.push({ trace });
  } catch (error) { results.push({ error:error.message }); }
}
const recoveryUs = results.flatMap(test => test.trace ? [test.trace.summary.recoveryUs] : []);
const recovery = { guest, results, failures:results.length-recoveryUs.length, smallestUs:Math.min(...recoveryUs), statisticsUs:statistics(recoveryUs) };
await save('recovery-repeats.json',recovery);
assert.equal(recovery.failures,0);
console.log('Dedicated-child recovery (µs):', recoveryUs.join(', '));

const match = { mode:'relay',difficulty:'standard',seconds:30 };
const running = await request('game/start',{match});
const inputs = [{player:1,timeUs:3000000,inputId:'rc2-race-a',source:'api'}, {player:2,timeUs:6000000,inputId:'rc2-race-l',source:'api'}];
for (const event of inputs) {
  const hit = await request('game/hit',{...event,matchId:running.matchId});
  assert.equal(hit.grade,'perfect');
}
const recording = await request('game/stop',{matchId:running.matchId});
assert.deepEqual(recording.events,inputs);
const metrics = technicalRaceSummary(recording.rows);
assert.equal(metrics.meanOffsetUs,0);
assert.ok(metrics.ipcP95Us > 0);
const job = await request('compare',{ settings:{count:2},events:recording.events,match },202);
const raw = await until(() => request('result?operation=' + job.operationId));
const pair = importRuns(raw);
assert.equal(compareRuns(pair.a,pair.b,'ab').comparable,true);
assert.deepEqual(raw.events,inputs);
await save('race-replay.json',{ recording, metrics, raw });
console.log('Native RC2 race scores, timing and matching replay IDs verified.');
