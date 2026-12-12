import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const order = ['model','metrics','qnx-race','instrumentation','adapter','doctor','report','evidence','quality','capsule','heatmap','triage','exhibit','controller','recovery','live','extras-ui','app'];
const destination = resolve(process.argv[2] ?? join(root,'public-demo'));
if (destination === resolve(root)) throw new Error('Choose a separate output directory.');
const seen = new Set(), bundles = [];
for (const name of order) {
  const source = await readFile(join(root,'src',name + '.mjs'),'utf8');
  const exports = [];
  const wrapped = source.replace(/^import \{([^}]+)\} from '\.\/([\w-]+)\.mjs';\r?$/gm, (_,symbols,dependency) => {
    if (!seen.has(dependency)) throw new Error('Unknown module order: ' + dependency);
    return 'const {' + symbols + '} = modules[' + JSON.stringify(dependency) + '];';
  }).replace(/^export (class|async function|function|const) ([a-zA-Z]\w*)/gm, (_, type, symbol) => {
    exports.push(symbol);
    return type + ' ' + symbol;
  });
  if (/^\s*(import|export)\s/m.test(wrapped)) throw new Error('Unsupported module syntax in ' + name);
  bundles.push('modules[' + JSON.stringify(name) + '] = (() => {\n' + wrapped +
    '\nreturn {' + exports.join(', ') + '};\n})();');
  seen.add(name);
}
const program = '"use strict";\n(() => {\nconst modules = Object.create(null);\n' + bundles.join('\n') + '\n})();';
if (/<\/script/i.test(program)) throw new Error('Script contains an HTML delimiter.');
const recordings = await Promise.all(['recorded-qnx','qnx-recovery','recorded-heatmap','sdk-sensor-pair','sdk-ipc-pair'].map(async name => {
  const raw = (await readFile(join(root, 'evidence', name + '.json'), 'utf8')).replace(/</g, '\\u003c');
  return `<script type="application/json" id="embedded-${name}">${raw}</script>`;
}));
const html = (await readFile(join(root,'index.html'),'utf8')).replace('<!-- QNX_RECORDINGS -->', () => recordings.join('\n')).replace(
  '<script type="module" src="./src/app.mjs"></script>', () => '<script defer src="./workbench.js"></script>');
const offline = html.replace('<script defer src="./workbench.js"></script>',
  () => '<script>addEventListener("DOMContentLoaded", () => {\n' + program + '\n});</script>');
await mkdir(destination,{recursive:true});
await writeFile(join(destination,'index.html'),html);
await writeFile(join(destination,'Open-Offline-Demo.html'),offline);
await writeFile(join(destination,'workbench.js'),program);
for (const name of ['styles.css','TEST_RESULTS.md','PROGRESS.md','README.md','README_JA.md','AI_USAGE.md','SETUP.md']) {
  await copyFile(join(root,name),join(destination,name));
}
const review = (await readFile(join(root,'REVIEW.html'),'utf8'))
  .replaceAll('href="./index.html','href="./Open-Offline-Demo.html');
await writeFile(join(destination,'REVIEW.html'),review);
for (const [folder, predicate] of [
  ['docs',name => /^(?:codelab-(?:en|ja)\.(?:md|html)|(?:live-api|hardware-rc|release-checklist|architecture|instrumentation|qnx-technologies|award-review)\.md)$/.test(name)],
  ['assets',name => /^cover(?:-rc2)?\.png$/.test(name)],
  ['captures',name => /^rc2?-[\w-]+\.png$/.test(name)],
  ['evidence',name => /^(recorded-qnx|qnx-recovery|recorded-heatmap|sdk-(sensor|ipc)-pair|sdk-overhead-summary)\.json$/.test(name)],
  ['sdk',name => /^deadline_lens\.[ch]$/.test(name)],
  ['sdk/examples',name => /^(periodic_sensor|ipc_control|workload|cpp_check)\.(?:c|h|cc)$/.test(name)],
  ['ci',name => name==='policy.json'],
  ['submission',name => /^(?:DEVPOST_(?:EN|JA)\.md|VIDEO-RC\.md|rc2-(?:en|ja)\.(?:srt|vtt)|Deadline-Lens-RC2\.mp4)$/.test(name)],
]) {
  await mkdir(join(destination,folder),{recursive:true});
  for (const file of await readdir(join(root,folder),{withFileTypes:true})) {
    if (file.isFile() && predicate(file.name)) await copyFile(join(root,folder,file.name),join(destination,folder,file.name));
  }
}
console.log('Static demo generated without third-party JavaScript dependencies.');

