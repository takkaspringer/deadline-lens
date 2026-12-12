import { spawnSync } from 'node:child_process';
import { mkdir,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const {values:{'out-dir':out}}=parseArgs({options:{'out-dir':{type:'string'}}});
const root=fileURLToPath(new URL('../',import.meta.url));
const examples=[['pass',0,'pass'],['fail',2,'fail'],['incompatible',3,'incompatible']];
if (out) await mkdir(out,{recursive:true});
for (const [name,exitCode,expected] of examples) {
  for (const [format,ext] of [['json','json'],['text','txt'],['junit','xml']]) {
    const run=spawnSync(process.execPath, ['tools/cli.mjs','gate','ci/fixtures/baseline.json',
      'ci/fixtures/'+name+'.json','--policy','ci/policy.json','--format',format],
      {cwd:root,encoding:'utf8',maxBuffer:1_000_000});
    if (run.status!==exitCode) throw new Error(name+' ('+format+') expected '+exitCode+'. '+run.stderr);
    if (format==='json' && JSON.parse(run.stdout).decision!==expected) throw new Error('Unexpected decision for '+name);
    if (out) await writeFile(join(out,name+'.'+ext),run.stdout,{flag:'wx'});
  }
  console.log(name+' -> '+exitCode+' ('+expected+')');
}

