import { fileURLToPath } from 'node:url';
import { dirname, join, parse } from 'node:path';
import { existsSync } from 'node:fs';

const defaults = [];
const options = process.argv.slice(2);
const supplied = flag => options.some(arg => arg === flag || arg.startsWith(flag + '='));
if (!supplied('--port')) defaults.push('--port','4197');
const app = fileURLToPath(new URL('../', import.meta.url));
for (const [flag, folder, marker] of [['--sdp', 'qnx800', 'qnxsdp-env.bat'], ['--qemu', 'qemu', 'qemu-system-x86_64.exe']]) {
  if (supplied(flag)) continue;
  let directory = app;
  const disk = parse(directory).root;
  while (directory !== disk && !existsSync(join(directory, 'tools', folder, marker))) directory = dirname(directory);
  if (directory === disk) {
    console.error(`Set ${flag} to the installed ${folder} directory. See SETUP.md.`);
    process.exit(1);
  }
  defaults.push(flag, join(directory, 'tools', folder));
}
process.argv.push('--workbench', ...defaults);
await import('../native/scripts/start.mjs');
