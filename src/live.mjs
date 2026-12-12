export function connectNative(onStatus) {
  let available = false;
  let operation;
  let cancelled = false;
  let state;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function request(path, body) {
    const response = await fetch(new URL(`./api/${path}`, location.href), {
      ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404 && path === 'status') return null;
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error ?? 'Local QNX service error.');
    return result;
  }
  async function status() {
    const next = await request('status');
    if (next?.type !== 'status') return;
    available = true;
    state = next;
    onStatus(next);
    return next;
  }
  const detected = ['http:', 'https:'].includes(location.protocol) ? status().then(found => {
      if (!found) return;
      setInterval(() => void status().catch(() => {
        state = { status: 'disconnected' }; onStatus(state);
      }), 1500);
      return found;
    }).catch(() => undefined) : Promise.resolve(undefined);
  return {
    detected,
    get available() { return available; },
    get state() { return state; },
    reconnect: () => request('reconnect', {}),
    recover: () => request('recovery', {}),
    async cancel() {
      cancelled = true;
      if (operation) await request('compare/cancel', { operationId: operation });
    },
    async compare(settings, replay = {}) {
      cancelled = false;
      const pending = await request('compare', { settings, ...replay });
      operation = pending.operationId;
      try {
        if (cancelled) await request('compare/cancel', { operationId: operation });
        const limit = performance.now() + (replay.events ? 135_000 : 115_000);
        while (performance.now() < limit && !cancelled) {
          const result = await request('result?operation=' + encodeURIComponent(operation));
          if (result) { await status(); return result; }
          const next = await status();
          if (!next || next.status === 'disconnected') throw new Error(next?.error || 'QNX disconnected during the comparison.');
          await wait(240);
        }
        if (cancelled) return null;
        await request('compare/cancel', { operationId: operation });
        throw new Error('QNX comparison timed out and was cancelled.');
      } finally { operation = undefined; }
    },
  };
}
