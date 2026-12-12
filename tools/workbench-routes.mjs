import { readFile } from 'node:fs/promises';

const files = new Set(['index.html', 'styles.css', 'REVIEW.html', 'README.md', 'README_JA.md', 'PROGRESS.md',
  'SETUP.md', 'TEST_RESULTS.md', 'AI_USAGE.md', 'CHANGELOG.md']);
const resources = /^(?:ci\/policy\.json|evidence\/(?:award-capsule|recorded-qnx|qnx-recovery|recorded-heatmap|sdk-(?:sensor|ipc)-pair|sdk-overhead-summary)\.json|src\/[a-z-]+\.mjs|sdk\/(?:examples\/)?[a-z_]+\.(?:c|h|cc)|(?:docs|submission)\/[\w.-]+\.(?:html|md|srt|vtt|mp4|svg)|(?:captures|assets)\/[\w.-]+\.(?:png|svg))$/;
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
  md: 'text/plain', srt: 'text/plain', vtt: 'text/vtt; charset=utf-8', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', mp4: 'video/mp4' };

export async function serveWorkbench(path, method, response) {
  if (!['GET', 'HEAD'].includes(method)) return false;
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!files.has(name) && !resources.test(name)) return false;
  try {
    const bytes = await readFile(new URL('../' + name, import.meta.url));
    const type = mime[name.split('.').at(-1)] ?? 'text/plain; charset=utf-8';
    response.writeHead(200, { 'Content-Type': type, 'Content-Length': bytes.length });
    response.end(method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
  return true;
}
