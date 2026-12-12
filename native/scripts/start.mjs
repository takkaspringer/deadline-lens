import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { compare, conditions, csv, inputIdentity, inputs, session } from '../host/experiment.mjs';
import { matchConfig } from '../ui/game-rules.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({
  options: {
    sdp: { type: 'string' }, qemu: { type: 'string' }, configuration: { type: 'string' }, port: { type: 'string' },
    workbench: { type: 'boolean' },
  },
});
const port = Number(values.port ?? '4170');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new RangeError('Invalid HTTP port.');
const host = `127.0.0.1:${port}`;
const serveWorkbench = values.workbench ? (await import('../../tools/workbench-routes.mjs')).serveWorkbench : null;
const { recoverySummary } = await import('../../src/recovery.mjs');
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/arena.mjs', ['arena.mjs', 'text/javascript; charset=utf-8']],
  ['/experience.mjs', ['experience.mjs', 'text/javascript; charset=utf-8']],
  ['/game-rules.mjs', ['game-rules.mjs', 'text/javascript; charset=utf-8']],
  ['/measurements.mjs', ['measurements.mjs', 'text/javascript; charset=utf-8']],
  ['/stadium.svg', ['stadium.svg', 'image/svg+xml']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);
const clients = new Set();
let guest;
let status = 'starting';
let error = '';
let busy = false;
let lastResult;
let progress;
let starting = false;
let game;
let lastRecording;
let cancellation;
let rebootRequested = false;
let stopping = false;

function sendEvent(client, data) {
  if (client.writableLength > 512_000) { client.destroy(); return; }
  client.write(`data: ${JSON.stringify(data)}\n\n`);
}
function publish(data) {
  for (const client of clients) sendEvent(client, data);
}
function snapshot() {
  return { type: 'status', status, error, busy, playing: Boolean(game), guest: guest?.guest };
}

async function boot() {
  if (starting || guest || stopping) return;
  starting = true;
  status = 'starting';
  error = '';
  publish(snapshot());
  try {
    await session(values, async connection => {
      if (stopping) return;
      guest = connection;
      status = 'ready';
      publish(snapshot());
      await once(connection.serial, 'close').catch(() => {});
    });
    status = 'disconnected';
  } catch (problem) {
    status = 'disconnected';
    error = problem.message;
  } finally {
    guest = undefined;
    clearTimeout(game?.timer);
    game = undefined;
    starting = false;
    publish(snapshot());
    if (rebootRequested) {
      rebootRequested = false;
      void boot();
    }
  }
}

async function endGame(current) {
  if (current.closing) return current.closing;
  clearTimeout(current.timer);
  current.closing = (async () => {
    try {
      await current.tail;
      current.connection.send('STOP');
      const result = await current.connection.next();
      if (result.type !== 'gameDone' || result.count !== current.rows.length)
        throw new Error('The QNX relay result was incomplete.');
      const recording = { ...result, matchId: current.matchId, match: current.match, events: current.events, rows: current.rows };
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      try {
        writeFileSync(join(root, 'logs', 'deadline-relay-' + stamp + '.json'), JSON.stringify(recording, null, 2) + '\n');
      } catch {
        recording.warning = 'The result is available in this session. Writing the local relay log failed.';
      }
      lastRecording = recording;
      return recording;
    } finally {
      if (game === current) game = undefined;
      publish(snapshot());
    }
  })();
  return current.closing;
}

function json(response, code, data) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function body(request) {
  if (!(request.headers['content-type'] ?? '').startsWith('application/json'))
    throw new TypeError('Expected application/json.');
  let content = '';
  for await (const chunk of request) {
    content += chunk;
    if (content.length > 131072) throw new RangeError('Request too large.');
  }
  const value = JSON.parse(content || '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Expected a JSON object.');
  return value;
}

async function handle(request, response) {
  if (request.headers.host !== host ||
      (request.headers.origin && request.headers.origin !== `http://${host}`)) {
    return json(response, 403, { error: 'Open this service using its local address.' });
  }
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'");
  const url = new URL(request.url, `http://${host}`);
  if (serveWorkbench && url.pathname === '/arena' && request.method === 'GET') {
    response.writeHead(302, { Location: '/arena/' });
    return response.end();
  }
  if (serveWorkbench && await serveWorkbench(url.pathname, request.method, response)) return;
  const path = serveWorkbench ? url.pathname.replace(/^\/arena(?=\/)/, '') : url.pathname;
  if (request.method === 'GET' && files.has(path)) {
    const [filename, type] = files.get(path);
    response.writeHead(200, { 'Content-Type': type });
    return response.end(readFileSync(join(root, 'ui', filename)));
  }
  if (request.method === 'GET' && path === '/data/relay.json') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return response.end(readFileSync(join(root, 'evidence', 'relay-full.json')));
  }
  if (request.method === 'GET' && path === '/data/benchmark.json') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return response.end(readFileSync(join(root, 'evidence', 'compare.json')));
  }
  if (request.method === 'GET' && path === '/api/events') {
    if (clients.size >= 16) return json(response, 503, { error: 'Too many open views.' });
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    clients.add(response);
    response.on('close', () => clients.delete(response));
    sendEvent(response, snapshot());
    if (lastResult) sendEvent(response, { type: 'result', result: lastResult });
    if (progress) sendEvent(response, { type: 'progress', progress });
    return;
  }
  if (request.method === 'GET' && path === '/api/status') return json(response, 200, snapshot());
  if (request.method === 'GET' && path === '/api/result') return json(response, 200,
    url.searchParams.has('operation') && lastResult?.operationId !== url.searchParams.get('operation') ? null : lastResult ?? null);
  if (request.method === 'GET' && path === '/api/compare.csv') {
    if (!lastResult) return json(response, 404, { error: 'Run a comparison first.' });
    response.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="deadline-lens-qnx.csv"',
    });
    return response.end(csv(lastResult));
  }
  if (request.method === 'POST' && path === '/api/reconnect') {
    void boot();
    return json(response, 202, snapshot());
  }
  if (request.method === 'POST' && path === '/api/recovery') {
    await body(request);
    if (!guest || status !== 'ready' || busy || game) return json(response, 409, { error: 'QNX is busy or disconnected.' });
    const connection = guest;
    busy = true;
    publish(snapshot());
    const startedAt = new Date().toISOString();
    const events = [];
    try {
      connection.send('RECOVERY');
      for (let n = 0; n < 9; n++) {
        const event = await connection.next(5000);
        if (event.type === 'recoveryDone') break;
        if (event.type !== 'recoveryEvent') throw new Error('Unexpected recovery event.');
        events.push({ kind: event.kind, atUs: event.atUs });
        if (n === 8) throw new Error('Recovery completion missing.');
      }
      const summary = recoverySummary(events);
      if (!summary.complete) throw new Error('Incomplete QNX recovery trace.');
      const result = { source: 'recorded-qnx', clock: 'guest-monotonic', startedAt,
        qnx: connection.guest.release, emulator: connection.emulator, events, summary };
      writeFileSync(join(root, 'logs', `recovery-${randomUUID()}.json`), JSON.stringify(result, null, 2) + '\n');
      return json(response, 200, result);
    } catch (failure) {
      if (connection.serial.destroyed) {
        if (guest || starting) rebootRequested = true;
        else void boot();
      }
      return json(response, 502, { error: failure.message });
    } finally {
      busy = false;
      publish(snapshot());
    }
  }
  if (request.method === 'POST' && path === '/api/game/start') {
    const input = await body(request);
    const match = matchConfig(input.match);
    if (!guest || status !== 'ready' || busy || game) return json(response, 409, { error: 'QNX is busy or disconnected.' });
    busy = true;
    lastRecording = undefined;
    const connection = guest;
    try {
      connection.send(match.seconds ? `PLAY3 ${match.modeId} ${match.difficultyId} ${match.seconds}` : `PLAY ${match.modeId} ${match.difficultyId}`);
      const started = await connection.next();
      if (started.type !== 'gameStart' || ['modeId', 'difficultyId', 'durationUs', 'intervalUs', 'windowUs', 'cues']
        .some(key => started[key] !== match[key])) throw new Error('QNX relay course did not match.');
      const current = { connection, match, matchId: randomUUID(), origin: performance.now(),
        events: [], rows: [], byId: new Map(), tail: Promise.resolve() };
      current.timer = setTimeout(() => void endGame(current).catch(() => connection.serial.destroy()), match.durationUs / 1000 + 90_000);
      current.timer.unref();
      game = current;
      return json(response, 200, { ...started, matchId: current.matchId, match });
    } catch (problem) {
      connection.serial.destroy();
      throw problem;
    } finally {
      busy = false;
      publish(snapshot());
    }
  }
  if (request.method === 'POST' && path === '/api/game/hit') {
    const input = await body(request);
    const { player, timeUs, matchId } = input;
    const current = game;
    if (!current || current.closing || (matchId != null && matchId !== current.matchId))
      return json(response, 409, { error: 'The relay is not accepting input.' });
    const index = current.events.length;
    const identity = inputIdentity(input, 'hit-' + index);
    const existing = current.byId.get(identity.inputId);
    if (existing) {
      if (existing.event.player !== player || existing.event.timeUs !== timeUs || existing.event.source !== identity.source)
        return json(response, 409, { error: 'That input ID already identifies a different event.' });
      return json(response, 200, await existing.pending);
    }
    const previous = current.events.at(-1)?.timeUs ?? 0;
    if (![1, 2].includes(player) || !Number.isInteger(timeUs) || timeUs < previous ||
        timeUs > current.match.durationUs || current.events.length >= 512)
      return json(response, 400, { error: 'Invalid relay input.' });
    const event = { player, timeUs, ...identity };
    current.events.push(event);
    const hostReceivedMs = performance.now() - current.origin;
    const pending = current.tail.then(async () => {
      const sent = performance.now();
      current.connection.send('HIT ' + player + ' ' + timeUs);
      const sample = await current.connection.next();
      if (sample.type !== 'sample' || sample.index !== index || sample.player !== player || sample.inputUs !== timeUs)
        throw new Error('QNX returned a different relay event.');
      const received = performance.now();
      const row = { ...sample, ...identity, hostReceivedMs, hostSentMs: sent - current.origin,
        hostReplyMs: received - current.origin, hostRttMs: received - sent };
      current.rows.push(row);
      return row;
    });
    current.byId.set(identity.inputId, { event, pending });
    current.tail = pending.catch(() => { current.connection.serial.destroy(); });
    return json(response, 200, await pending);
  }
  if (request.method === 'POST' && path === '/api/game/stop') {
    const { matchId } = await body(request);
    const current = game;
    if (!current) return lastRecording && (matchId == null || matchId === lastRecording.matchId)
      ? json(response, 200, lastRecording)
      : json(response, 409, { error: 'No relay is running.' });
    if (matchId != null && matchId !== current.matchId)
      return json(response, 409, { error: 'This view does not own the current relay.' });
    try {
      return json(response, 200, await endGame(current));
    } catch (problem) {
      current.connection.serial.destroy();
      throw problem;
    }
  }
  if (request.method === 'POST' && path === '/api/compare/cancel') {
    const { operationId } = await body(request);
    if (!cancellation || (operationId != null && cancellation.id !== operationId))
      return json(response, 409, { error: 'No matching comparison is running.' });
    cancellation.requested = true;
    rebootRequested = true;
    status = 'starting';
    publish(snapshot());
    cancellation.connection.serial.destroy();
    return json(response, 202, { accepted: true });
  }
  if (request.method === 'POST' && path === '/api/compare') {
    const input = await body(request);
    const settings = conditions(input.settings);
    const events = inputs(input.events, settings);
    const match = matchConfig(input.match);
    if (!guest || status !== 'ready' || busy || game) return json(response, 409, { error: 'QNX is not ready or is already measuring.' });
    busy = true;
    error = '';
    progress = { settings, events, match, runs: { fixed: [], inherit: [] }, guest: guest.guest };
    publish({ type: 'progress', progress });
    publish(snapshot());
    const connection = guest;
    const operation = { connection, requested: false, id: randomUUID() };
    cancellation = operation;
    json(response, 202, { accepted: true, count: events.length, operationId: operation.id });
    try {
      const result = await compare(connection, settings, events, message => {
        if (message.type === 'sample') progress.runs[message.mode].push(message);
        publish(message);
      }, match);
      if (operation.requested) return;
      result.operationId = operation.id;
      lastResult = result;
      try {
        const folder = join(root, 'logs');
        mkdirSync(folder, { recursive: true });
        const filename = `deadline-lens-${result.experiment.experimentId}`;
        writeFileSync(join(folder, filename + '.json'), JSON.stringify(result, null, 2) + '\n');
        writeFileSync(join(folder, filename + '.csv'), csv(result));
      } catch {
        publish({ type: 'warning', message: 'The result is available in the browser. Writing the local experiment log failed.' });
      }
      publish({ type: 'result', result: lastResult });
    } catch (failure) {
      if (!operation.requested) error = failure.message;
      connection.serial.destroy();
    } finally {
      progress = undefined;
      cancellation = undefined;
      busy = false;
      if (operation.requested) publish({ type: 'cancelled' });
      publish(snapshot());
    }
    return;
  }
  json(response, 404, { error: 'Unknown route.' });
}

const server = createServer((request, response) => {
  handle(request, response).catch(problem => {
    if (!response.headersSent) json(response, 400, { error: problem.message });
    else response.end();
  });
});
server.on('error', failure => {
  console.error(failure.code === 'EADDRINUSE' ? `Port ${port} is in use. Try --port with an available port.` : failure.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Deadline Lens · http://${host}`);
  void boot();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    for (const client of clients) client.end();
    server.close();
    guest?.serial.destroy();
  });
}
