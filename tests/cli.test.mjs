import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const entry = fileURLToPath(new URL('../tools/cli.mjs',import.meta.url));
const cli = (...args) => spawnSync(process.execPath,[entry,...args],{ encoding:'utf8',maxBuffer:4_000_000 });
test('CLI preserves export provenance and distinguishes budget, metadata and IO errors', () => {
  const folder = mkdtempSync(join(tmpdir(),'dl-r3-cli-'));
  const outputs = Object.fromEntries(['pair','base','other','caps','safe','fixed','csv','html'].map(x=>[x,join(folder,x)]));
  assert.equal(cli('run','--out',outputs.pair).status,0);
  assert.equal(cli('run','--out',outputs.pair).status,1);
  assert.equal(cli('baseline',outputs.pair,'--out',outputs.base).status,0);
  assert.equal(cli('run','--preset','idle','--out',outputs.other).status,0);
  assert.equal(cli('export',outputs.pair,'--out',outputs.csv).status,0);
  assert.match(readFileSync(outputs.csv,'utf8'),/educational-simulation/);
  assert.equal(cli('report',outputs.pair,'--language','ja','--out',outputs.html).status,0);
  assert.match(readFileSync(outputs.html,'utf8'),/lang="ja"/);
  writeFileSync(outputs.caps,'{"missRate":0,"ipcP99Us":2000}');
  const run = (...parts) => cli('regression-check',...parts,'--budget',outputs.caps);
  assert.equal(run(outputs.base,outputs.pair,'--case','b').status,0);
  assert.equal(run(outputs.base,outputs.other).status,3);
  assert.equal(cli('baseline',outputs.pair,'--case','a','--out',outputs.fixed).status,0);
  assert.equal(run(outputs.fixed,outputs.pair,'--case','a').status,2);
    assert.equal(existsSync(outputs.safe),false);
  const doc = cli('evidence',outputs.pair,'--out',outputs.safe);
  assert.equal(doc.status,0,doc.stderr);
  const checked=cli('verify-evidence',outputs.safe,outputs.pair);
  assert.equal(checked.status,0,checked.stderr);
  assert.equal(JSON.parse(checked.stdout).verified,true);
  const candidate=JSON.parse(readFileSync(outputs.pair,'utf8'));
  candidate.b.samples[0].ipcUs=null;
  writeFileSync(outputs.other,JSON.stringify(candidate));
  assert.equal(run(outputs.base,outputs.other,'--format','text').status,4);
  assert.match(run(outputs.base,outputs.other,'--format','text').stdout,/incomplete/);
  assert.equal(cli('verify-evidence',outputs.safe,outputs.other).status,1);
  if (process.platform==='win32') {
    const io=cli('run','--out',join(folder,'file:invalid\\missing'));
    assert.equal(io.status,1); // An invalid destination is an input error.
  }
});

