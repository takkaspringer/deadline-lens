import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
const url = new URL('../public-demo/Open-Offline-Demo.html',import.meta.url);
try {
  await access(fileURLToPath(url),constants.R_OK);
} catch {
  console.error('Run node tools/build-static.mjs or extract the integration archive.');
  process.exit(1);
}
if (process.argv.includes('--demo')) url.searchParams.set('view','demo');
if (process.argv.includes('--print') || process.platform !== 'win32') console.log(url.href);
else {
  const open = spawn('rundll32.exe',['url.dll,FileProtocolHandler',url.href],{windowsHide:true,stdio:'ignore'});
  open.on('error',()=>{ console.error(url.href); process.exitCode=1; });
  open.unref();
}
