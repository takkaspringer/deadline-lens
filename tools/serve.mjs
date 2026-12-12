import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { values: { port: portText, open, demo } } = parseArgs({ options: {
  port: {type:'string',default:'4193'}, open: {type:'boolean'}, demo: {type:'boolean'},
} });
const port = Number(portText);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error('Choose a port from 1024 to 65535.'); process.exit(1);
}
const host = '127.0.0.1:' + port;
const root = fileURLToPath(new URL('../', import.meta.url));
const types = { html:'text/html', css:'text/css', mjs:'text/javascript', md:'text/plain', svg:'image/svg+xml',
  png:'image/png', mp4:'video/mp4', json:'application/json', srt:'text/plain', vtt:'text/vtt', c:'text/plain', h:'text/plain', cc:'text/plain' };
const files = new Set(['index.html','styles.css','REVIEW.html','README.md','README_JA.md','PROGRESS.md','SETUP.md',
  'TEST_RESULTS.md','AI_USAGE.md','CHANGELOG.md']);
const folders = /^(?:ci\/policy\.json|evidence\/(?:recorded-heatmap|recorded-qnx|qnx-recovery|sdk-(?:sensor|ipc)-pair|sdk-overhead-summary)\.json|src\/[a-z-]+\.mjs|sdk\/(?:examples\/)?[a-z_]+\.(?:c|h|cc)|(?:docs|submission)\/[\w.-]+\.(?:html|md|srt|vtt|mp4)|(?:captures|assets)\/[\w.-]+\.(?:png|svg))$/i;
const server = createServer(async (req,res) => {
  if (req.headers.host !== host) { res.writeHead(400).end(); return; }
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
  const raw = req.url.split('?')[0];
  if (!raw.startsWith('/') || !/^\/[A-Za-z0-9_./-]*$/.test(raw) || raw.split('/').includes('..')) { res.writeHead(400).end(); return; }
  const path = raw.replace(/^\/(?:preview\/)?/, '') || 'index.html';
  if (!files.has(path) && !folders.test(path)) { res.writeHead(404).end('Page unavailable.'); return; }
  try {
    const body = await readFile(join(root, path));
    const headers = {'Content-Type': types[path.split('.').at(-1)] + (/\.(?:png|mp4)$/.test(path) ? '' : '; charset=utf-8'),
      'Content-Length':body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
    res.writeHead(200,headers).end(req.method === 'HEAD' ? undefined : body);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Page unavailable.');
  }
});
server.on('error',error => {
  console.error(error.code === 'EADDRINUSE' ? 'Port reserved or busy. Pass --port with an available loopback port.' : error.message);
  process.exitCode = 1;
});
server.listen(port,'127.0.0.1',() => {
  const url = 'http://' + host + '/' + (demo ? '?view=demo' : '');
  console.log('Dependency-free staging preview · ' + url);
  if (open && process.platform === 'win32') {
    const browser = spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore'});
    browser.on('error',() => console.error('Open the preview URL in your browser.'));
    browser.unref();
  }
});

