import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

export async function browserSession() {
  const executable = [process.env.DEADLINE_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(path => path && existsSync(path));
  if (!executable) throw new Error('Set DEADLINE_BROWSER to the local Chromium browser executable.');
  const profile = resolve('.local-build', 'browser-' + randomUUID());
  await mkdir(profile, { recursive: true });
  const log = openSync(resolve(profile, 'driver.log'), 'wx');
  const browser = spawn(executable, ['--headless=new', '--no-first-run', '--disable-background-networking', '--disable-gpu',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', log, log] });
  closeSync(log);
  let socket;
  const close = () => { socket?.close(); if (browser.exitCode === null) browser.kill(); };
  try {
    let port;
    for (let i = 0; i < 100 && !port; i++) {
      if (browser.exitCode !== null) throw new Error('Headless Chromium exited during startup.');
      port = (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0].trim();
      if (!port) await delay(100);
    }
    if (!/^\d+$/.test(port)) throw new Error('Chromium DevTools did not start.');
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json());
    socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((accept, reject) => {
      socket.addEventListener('open', accept, { once: true }); socket.addEventListener('error', reject, { once: true });
    });
    const pending = new Map(), listeners = new Map();
    let sequence = 0;
    socket.addEventListener('message', ({ data }) => {
      const reply = JSON.parse(data);
      if (reply.id) {
        const method = pending.get(reply.id);
        if (!method) return;
        pending.delete(reply.id);
        if (reply.error) method.reject(new Error(reply.error.message));
        else method.accept(reply.result);
      } else listeners.get(reply.method)?.(reply.params);
    });
    socket.addEventListener('close', () => {
      for (const queued of pending.values()) queued.reject(new Error('Chromium DevTools closed.'));
      pending.clear();
    });
    const call = (method, params = {}) => new Promise((accept, reject) => {
      const id = ++sequence;
      pending.set(id, { accept, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    async function until(expression, timeout = 20_000) {
      const deadline = performance.now() + timeout;
      do {
        const value = await evaluate(expression);
        if (value) return value;
        await delay(130);
      } while (performance.now() < deadline);
      throw new Error('Browser condition timed out: ' + expression);
    }
    await call('Page.enable');
    await call('Runtime.enable');
    return { call, evaluate, until, close, on: (event, handler) => listeners.set(event, handler),
      size: (width, height, mobile = false) => call('Emulation.setDeviceMetricsOverride', { width, height, mobile, deviceScaleFactor: 1 }),
      navigate: url => call('Page.navigate', { url }),
      click: id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`),
      screenshot: async (format = 'png') => Buffer.from((await call('Page.captureScreenshot', { format })).data, 'base64') };
  } catch (error) { close(); throw error; }
}
