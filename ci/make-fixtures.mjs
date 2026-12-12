import { mkdir,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preset,simulatePair } from '../src/model.mjs';
import { importRuns } from '../src/adapter.mjs';

const directory=fileURLToPath(new URL('./fixtures/',import.meta.url));
const time=()=> '2026-12-11T00:00:00.000Z';
const base=importRuns(simulatePair(preset('inversion'),time)).b;
const pass=structuredClone(base), fail=structuredClone(base);
base.id='fixture-baseline';
pass.id='fixture-pass';
fail.id='fixture-fail';
for (const row of fail.samples) {
  // Insert a modeled end-of-IPC delay. This is a synthetic CI fixture.
  row.ipcUs+=3000;
  row.elapsedUs+=3000;
  row.replyAtUs+=3000;
  for (const event of row.events) {
    if (event.kind==='reply') event.at+=3000;
    if (event.kind==='blocked' && event.lane==='high') event.end+=3000;
  }
}
const incompatible=importRuns(simulatePair(preset('idle'),time)).b;
incompatible.id='fixture-incompatible';
await mkdir(directory,{recursive:true});
for (const [file,run] of Object.entries({baseline:base,pass,fail,incompatible}))
  await writeFile(join(directory,file+'.json'),JSON.stringify(run,null,2)+'\n',{flag:'wx'});

