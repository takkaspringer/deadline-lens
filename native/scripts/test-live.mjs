import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cueFor, judgeInput, matchConfig } from '../ui/game-rules.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:4170';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const abort = new AbortController();
const output = process.argv[3] ?? 'logs/deadline-lens-test-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
const report = { driver: 'Node HTTP/SSE test against the live QNX guest', games: {}, repetitions: [] };
let status;
let result;
let cancelled = false;

async function request(path, data, expected = 200) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: AbortSignal.timeout(7000) });
  const body = await response.json();
  assert.equal(response.status, expected, body.error);
  return body;
}

async function until(condition, name, duration = 22000) {
  const end = performance.now() + duration;
  while (!condition()) {
    if (performance.now() > end) throw new Error('Timed out: ' + name);
    await pause(50);
  }
}

async function listen() {
  const response = await fetch(base + '/api/events', { signal: abort.signal });
  assert.equal(response.status, 200);
  let buffer = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk.replaceAll('\r', '');
    while (buffer.includes('\n\n')) {
      const end = buffer.indexOf('\n\n');
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const message = JSON.parse(line.slice(6));
      if (message.type === 'status') status = message;
      if (message.type === 'result') result = message.result;
      if (message.type === 'cancelled') cancelled = true;
    }
  }
}

async function comparison(settings, events, match) {
  const old = result;
  await request('/api/compare', { settings, events, match }, 202);
  await until(() => result && result !== old && !status.busy, 'comparison');
  return result;
}

const listening = listen().catch(error => { if (!abort.signal.aborted) console.error(error.message); });
try {
  await until(() => status?.status === 'ready', 'QNX boot');
  report.guest = status.guest;
  assert.equal(status.guest.release, '8.0.0');
  await request('/api/compare', { settings: { loadUs: 20_001 } }, 400);
  await request('/api/game/start', { match: { mode: 'fake' } }, 400);
  for (const mode of ['relay', 'solo', 'training']) {
    const match = matchConfig({ mode, difficulty: mode === 'training' ? 'easy' : 'standard' });
    const start = await request('/api/game/start', { match });
    assert.equal(start.durationUs, match.durationUs);
    const opening = [
      { player: 2, timeUs: match.intervalUs - 300_000 }, cueFor(match, 1),
      { ...cueFor(match, 1), timeUs: match.intervalUs + 130_000 },
      { ...cueFor(match, 2), timeUs: 2 * match.intervalUs + 151_000 },
    ];
    const used = new Set();
    const rows = [];
    for (const [index, event] of opening.entries()) {
      const input = { ...event, matchId: start.matchId, inputId: 'test-' + index, source: 'api' };
      const row = await request('/api/game/hit', input);
      const expected = judgeInput(match, event, used, Boolean(row.miss));
      assert.deepEqual([row.grade, row.points, row.reason], [expected.grade, expected.points, expected.reason]);
      assert.equal(row.releaseUs % 10_000, 0);
      assert.ok(row.hostReceivedMs <= row.hostSentMs && row.hostSentMs <= row.hostReplyMs);
      if (index === 1) assert.deepEqual(await request('/api/game/hit', input), row);
      rows.push(row);
    }
    await request('/api/game/hit', { matchId: 'old', player: 1, timeUs: 10 }, 409);
    const done = await request('/api/game/stop', { matchId: start.matchId });
    assert.equal(done.count, 4);
    assert.deepEqual(done.rows, rows);
    assert.deepEqual(await request('/api/game/stop', { matchId: start.matchId }), done);
    report.games[mode] = { match, rows, score1: done.score1, score2: done.score2 };
  }
  // A genuine comparison with two recorded, labeled inputs. These host test inputs are scripted.
  const match = matchConfig({ mode: 'solo' });
  const events = [cueFor(match, 1), cueFor(match, 2)].map((event, i) => ({ ...event, inputId: 'capture-' + i, source: 'api' }));
  const relay = await comparison({ count: 2 }, events, match);
  assert.deepEqual(relay.events, events);
  assert(relay.runs.fixed.every(row => row.grade === 'perfect' && row.player === 1));
  assert(relay.runs.inherit.every(row => row.grade === 'perfect' && row.player === 1));
  report.scoringReplay = relay;
  for (const loadUs of [12_000, 12_000, 12_000, 0]) {
    const measured = await comparison({ count: 24, loadUs });
    assert.equal(measured.settings.loadUs, loadUs);
    assert.equal(measured.runs.fixed.length, 24);
    assert.equal(measured.runs.inherit.length, 24);
    assert(measured.runs.fixed.every(row => row.priority === 10));
    assert(measured.runs.inherit.every(row => row.priority === 12));
    report.repetitions.push(measured);
  }
  await request('/api/compare', { settings: { count: 80, periodUs: 100_000, loadUs: 20_000 } }, 202);
  await request('/api/compare/cancel', {}, 202);
  await until(() => cancelled && status?.status === 'ready' && !status.busy, 'cancel and guest restart');
  report.afterCancel = await comparison({ count: 3 });
  const csv = await fetch(base + '/api/compare.csv', { signal: AbortSignal.timeout(3000) });
  assert.equal(csv.status, 200);
  assert.equal((await csv.text()).trimEnd().split('\n').length, 7);
  const foreign = await fetch(base + '/api/result', { headers: { Origin: 'https://example.invalid' } });
  assert.equal(foreign.status, 403);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log('Live QNX: three courses, input validation and idempotency, same-input scoring replay, 4 comparisons, cancel/restart and CSV passed.');
  console.log(report.repetitions.map(entry => ({ loadUs: entry.settings.loadUs, statistics: Object.fromEntries(
    Object.entries(entry.statistics).map(([mode, run]) => [mode, [run.misses, run.metrics.ipcUs.p99]])) })));
} finally {
  abort.abort();
  await listening;
}
