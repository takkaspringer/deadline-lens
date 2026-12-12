import { createInterface } from 'node:readline';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { withQnxGuest } from '../native/scripts/run-qnx-lab.mjs';

const { values } = parseArgs({ options: { sdp: { type: 'string' }, qemu: { type: 'string' },
  configuration: { type: 'string' }, out: { type: 'string', default: '.local-build/sdk-evidence' } } });
if (!values.sdp || !values.qemu) throw new Error('Specify --sdp and --qemu. See docs/instrumentation.md.');
const out = resolve(values.out);
await mkdir(out, { recursive: true });
const wanted = new Set(['sensor-idle-a', 'sensor-load-b', 'sensor-load-a', 'sensor-idle-b', 'ipc-fixed', 'ipc-inherit', 'cpp-overflow',
  'overhead-off-a-stats', 'overhead-on-b-stats', 'overhead-on-a-stats', 'overhead-off-b-stats', 'overhead-on-b', 'overhead-on-a']);
const startedAt = new Date().toISOString();
const result = await withQnxGuest({ ...values, profile: 'sdk' }, async ({ serial, emulator, serialLog }) => {
  const timer = setTimeout(() => serial.destroy(new Error('SDK guest timed out.')), 45_000);
  const lines = createInterface({ input: serial, crlfDelay: Infinity });
  const captures = new Map(), transcript = [];
  try {
    for await (const line of lines) {
      if (line.length > 750_000 || transcript.length > 1000) throw new Error('SDK serial transcript exceeded its bounds.');
      transcript.push(line);
      if (line.includes('DEADLINE_SDK_COMPLETE')) break;
      if (!line.startsWith('{"schema":"deadline-lens/')) continue;
      const data = JSON.parse(line);
      const id = data.schema === 'deadline-lens/sdk-overhead/v1' ? data.id + '-stats' : data.experimentId;
      if (!wanted.has(id) || captures.has(id)) throw new Error('Unexpected or duplicate guest dataset ' + id);
      captures.set(id, line);
    }
  } finally {
    clearTimeout(timer); lines.close();
    await writeFile(serialLog, transcript.join('\n') + '\n', { flag: 'wx' });
  }
  const missing = [...wanted].filter(id => !captures.has(id));
  if (missing.length) throw new Error(`Guest datasets missing: ${missing.join(', ')}. Serial tail: ${transcript.filter(s => !s.startsWith('{')).slice(-12).join(' ')}`);
  for (const [id, raw] of captures) await writeFile(join(out, id + '.json'), raw + '\n', { flag: 'wx' });
  return { startedAt, finishedAt: new Date().toISOString(), emulator, vcpus: 1, ramMiB: 256,
    target: 'x86pc', serialLineEndings: 'Files retain each guest JSON line with a terminating LF.', captured: [...captures.keys()] };
});
await writeFile(join(out, 'environment.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(`QNX SDK examples: ${result.captured.length} verified serial datasets in ${out}`);
