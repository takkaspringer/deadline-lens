import { readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { isDeepStrictEqual } from 'node:util';
import { importRuns } from '../src/adapter.mjs';
import { compareRuns, budget, summary } from '../src/metrics.mjs';
import { simulatePair, preset, VERSION } from '../src/model.mjs';
import { diagnose, diagnosePair } from '../src/doctor.mjs';
import { buildReport, csv } from '../src/report.mjs';
import { analysisFor } from '../src/evidence.mjs';
import { recoveryModel } from '../src/recovery.mjs';
import { qualityGate, gateText, gateJUnit } from '../src/quality.mjs';
import { CAPSULE_SCHEMA, makeCapsule, verifyCapsule } from '../src/capsule.mjs';

const usage = [
  'Deadline Lens ' + VERSION + ' CLI',
  '  run [--preset inversion] [--config settings.json] [--out results.json]',
  '  compare results.json [--format text|json]',
  '  diagnose results.json | export results.json --out samples.csv',
  '  report results.json [--language ja] --out report.html',
  '  baseline results.json [--case a|b] --out baseline.json',
  '  regression-check baseline.json candidate.json --budget budgets.json [--case a|b] [--format text|json]',
  '  gate baseline.json candidate.json --policy policy.json [--case a|b] [--format json|text|junit]',
  '  capsule-create results.json [--policy policy.json] --out capsule.json',
  '  capsule-open capsule.json [--format json|html] [--language ja]',
  '  evidence results.json --out bundle.json',
  '  verify-evidence bundle.json results.json',
  '  recovery-model',
  'Exit codes: 0 pass, 1 input, 2 budget exceeded, 3 incompatible, 4 insufficient, 5 environment.',
  'The run command uses the educational simulation.',
].join('\n');
const json = value => JSON.stringify(value, null, 2) + '\n';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function readJson(path, ceiling = 5_000_000) {
  if (!path) throw new Error('JSON path missing.');
  const info = await stat(path);
  if (!info.isFile() || info.size > ceiling) throw new Error('Choose a JSON file within the byte limit.');
  const raw = await readFile(path);
  if (raw.length > ceiling) throw new Error('JSON file exceeds the byte limit.');
  return { raw, data: JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')) };
}
function evidence({raw,data}) {
  const pair = importRuns(data);
  return { schema:'deadline-lens/evidence/v1', originalSha256:sha(raw), originalBytes:raw.length,
    normalizedSha256:sha(json(pair)), ...pair, analysis:analysisFor(pair),
    replay:{ command:'node tools/cli.mjs verify-evidence BUNDLE ORIGINAL',
      recipe:pair.a.source === 'educational-simulation' ? 'Use run --config with the saved arm settings; check input sequence and seed.' :
        'Repeat on the authorized QNX target with the recorded producer and matching settings.' } };
}
async function readRuns(path) {
  const input = (await readJson(path,15_000_000)).data;
  return input?.schema===CAPSULE_SCHEMA ? (await verifyCapsule(input)).pair : importRuns(input);
}
function choose(pair, condition) {
  if (!condition) return pair.b ?? pair.a;
  if (!['a','b'].includes(condition) || !pair[condition]) throw new Error('Requested condition is unavailable.');
  return pair[condition];
}
function outcome(regression, mark) {
  if (!regression.comparable) return 3;
  if (regression.insufficient || regression.direction === 'not-comparable' || mark?.status === 'insufficient-data') return 4;
  return mark?.status === 'over-budget' ? 2 : 0;
}
function human(regression, mark, code) {
  const text = ['Decision '+code+' · '+regression.direction, ...regression.reasons.map(reason => '- '+reason)];
  if (regression.insufficient) text.push('A required timing metric or deadline outcome is incomplete.');
  for (const item of mark?.checks ?? []) {
    const pct = item.metric === 'missRate';
    const value = x => x == null ? 'unavailable' : pct ? (x*100).toFixed(2)+'%' : x+' us';
    text.push(item.metric + ': ' + value(item.actual) + ' / ' + value(item.limit) +
      ' · ' + item.status + ' · n=' + item.n + (item.tailCaution ? ' · small sample' : ''));
  }
  return text.join('\n')+'\n';
}
async function main() {
  const [command = 'help', ...args] = process.argv.slice(2);
  if (command === 'help' || command === '--help') { process.stdout.write(usage+'\n'); return; }
  const options = { preset:{type:'string'}, config:{type:'string'}, out:{type:'string'}, language:{type:'string'},
    budget:{type:'string'}, case:{type:'string'}, format:{type:'string'}, policy:{type:'string'} };
  const { values:{preset:presetId='inversion',config,out,language='en',budget:limits,case:which,format='json',policy}, positionals } =
    parseArgs({ args, options, allowPositionals:true });
  if (which!=null && !['a','b'].includes(which)) throw new TypeError('Case must be a or b.');
  if (!['en','ja'].includes(language) || !['json','text','junit','html'].includes(format)) throw new Error('Invalid language or format.');
  const expected = {run:0,compare:1,diagnose:1,export:1,report:1,baseline:1,'regression-check':2,evidence:1,'verify-evidence':2,'recovery-model':0,gate:2,'capsule-create':1,'capsule-open':1};
  if (!Object.hasOwn(expected,command) || positionals.length !== expected[command]) throw new Error(usage);
  let output, code=0;
  if (command === 'run') {
    const extra = config ? (await readJson(config)).data : {};
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Settings must be an object.');
    output = json(simulatePair({...preset(presetId),...extra}));
  } else if (command === 'gate') {
    if (!['json','text','junit'].includes(format)) throw new TypeError('gate format must be json, text or junit.');
    const base=await readRuns(positionals[0]), candidate=await readRuns(positionals[1]);
    const result=qualityGate(choose(base.b ? base : {a:base.a}, base.b ? which : undefined),
      choose(candidate.b ? candidate : {a:candidate.a}, candidate.b ? which : undefined),(await readJson(policy)).data);
    code=result.exitCode;
    output=format==='text' ? gateText(result) : format==='junit' ? gateJUnit(result) : json(result);
  } else if (command === 'capsule-create') {
    const {raw}=await readJson(positionals[0]);
    const original=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
    output=json(await makeCapsule(original,policy ? (await readJson(policy)).data : null));
  } else if (command === 'capsule-open') {
    if (!['json','html'].includes(format)) throw new TypeError('capsule-open format must be json or html.');
    const {pair,...results}=await verifyCapsule((await readJson(positionals[0],15_000_000)).data);
    output=format==='html' ? buildReport(pair.a,pair.b,language) : json({verified:true,...results});
  } else if (command === 'recovery-model') {
    output = json(recoveryModel());
  } else if (command === 'evidence') {
    output = json(evidence(await readJson(positionals[0])));
  } else if (command === 'verify-evidence') {
    const saved = (await readJson(positionals[0],15_000_000)).data;
    const recomputed = evidence(await readJson(positionals[1]));
    if (!isDeepStrictEqual(saved,recomputed)) throw new Error('Evidence verification failed. Check original bytes and generated results.');
    output = json({ verified:true,originalSha256:recomputed.originalSha256,normalizedSha256:recomputed.normalizedSha256 });
  } else {
    const pair = await readRuns(positionals[0]);
    if (command === 'compare') {
      if (!pair.b) throw new Error('A/B comparison requires two conditions.');
      const result = compareRuns(pair.a,pair.b,'ab');
      code=outcome(result);
      output=format==='text' ? human(result,null,code) : json(result);
    } else if (command === 'diagnose') {
      output=json({a:diagnose(pair.a),b:pair.b ? diagnose(pair.b):null,
        differences:pair.b ? diagnosePair(pair.a,pair.b):null});
    } else if (command === 'export') output=csv(pair.a,...(pair.b ? [pair.b]:[]));
    else if (command === 'report') output=buildReport(pair.a,pair.b,language);
    else if (command === 'baseline') {
      const run=choose(pair,which);
      if (run.status !== 'complete') { code=4; output=json({error:'Baseline run is incomplete.'}); }
      else output=json(run);
    } else {
      const current=choose(await readRuns(positionals[1]),which);
      const regression=compareRuns(pair.b ? choose(pair,which):pair.a,current);
      const mark=budget(current,(await readJson(limits)).data);
      code=outcome(regression,mark);
      output=format==='text' ? human(regression,mark,code) : json({regression,budget:mark,metrics:summary(current)});
    }
  }
  if (out) await writeFile(out,output,{encoding:'utf8',flag:'wx'});
  else process.stdout.write(output);
  process.exitCode=code;
}
main().catch(error => {
  console.error(error.message);
  process.exitCode=['EACCES','EPERM','EIO','ENOSPC','EROFS','ENOTDIR','EBUSY','EMFILE','ENOMEM'].includes(error.code) ? 5 : 1;
});

