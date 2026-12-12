import { summary, comparability } from './metrics.mjs';

export const POLICY_SCHEMA = 'deadline-lens/quality-policy/v1';
export const GATE_CODE = Object.freeze({ pass:0, input:1, fail:2, incompatible:3, insufficient:4, environment:5 });

const TIMING = { ipc:'ipcUs', wake:'wakeUs', elapsed:'elapsedUs', work:'workUs' };
const DEFINITIONS = new Map([
  ...Object.entries(TIMING).flatMap(([key,group]) =>
    ['p50','p95','p99','max'].map(stat => [key+(stat === 'max' ? 'Max' : 'P'+stat.slice(1))+'Us', [group,stat]])),
  ['missRate',['missRate','fraction']],
]);
export const QUALITY_METRICS = Object.freeze([...DEFINITIONS.keys()]);
function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function finite(value, min, max) { return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max; }
function integer(value, min, max) { return Number.isInteger(value) && finite(value,min,max); }
function unknown(value, keys) { return Object.keys(value).some(key=>!keys.includes(key)); }

export function validatePolicy(value) {
  if (!record(value) || value.schema !== POLICY_SCHEMA || unknown(value,['schema','minimumSamples','rules']))
    throw new TypeError('Unrecognized quality policy.');
  const minimumSamples = value.minimumSamples ?? 1;
  if (!integer(minimumSamples,1,10000) || !record(value.rules) || !Object.keys(value.rules).length)
    throw new TypeError('Supply quality rules and a valid minimum sample count.');
  const rules = Object.fromEntries(Object.entries(value.rules).sort(([a],[b])=>a < b ? -1 : a === b ? 0 : 1).map(([name,rule])=>{
    if (!DEFINITIONS.has(name) || !record(rule) || unknown(rule,['max','absoluteTolerance','relativeTolerance','minimumSamples']) ||
        !['max','absoluteTolerance','relativeTolerance'].some(key=>Object.hasOwn(rule,key)))
      throw new TypeError('Invalid quality rule: '+name);
    const max = name === 'missRate' ? 1 : 1e12;
    for (const key of ['max','absoluteTolerance','relativeTolerance']) {
      if (Object.hasOwn(rule,key) && !finite(rule[key],0,key === 'relativeTolerance' ? 100 : max))
        throw new TypeError('Invalid '+key+' for '+name);
    }
    const needed = rule.minimumSamples ?? (name.includes('P99') ? Math.max(minimumSamples,100) : minimumSamples);
    if (!integer(needed,minimumSamples,10000)) throw new TypeError('Invalid minimumSamples for '+name);
    return [name,{ ...Object.fromEntries(['max','absoluteTolerance','relativeTolerance'].filter(k=>Object.hasOwn(rule,k)).map(k=>[k,rule[k]])),
      minimumSamples:needed }];
  }));
  return {schema:POLICY_SCHEMA,minimumSamples,rules};
}

function metric(stats, name) {
  const [group,stat] = DEFINITIONS.get(name);
  return group === 'missRate' ? { n:stats.outcomeCount,value:stats.missRate } :
    { n:stats.metrics[group].n,value:stats.metrics[group][stat] };
}

export function qualityGate(baseline, candidate, config) {
  const policy = validatePolicy(config);
  const conditions = comparability(baseline,candidate);
  const base = summary(baseline), current = summary(candidate);
  const counts = [base.count,current.count];
  const checks = Object.entries(policy.rules).map(([name,rule])=>{
    const a=metric(base,name), b=metric(current,name);
    const adequate = conditions.comparable && [base,current].every(s=>s.status==='complete') &&
      a.value != null && b.value != null && a.n===counts[0] && b.n===counts[1] && a.n>=rule.minimumSamples && b.n>=rule.minimumSamples;
    const change = adequate ? b.value-a.value : null;
    const relativeRule = rule.absoluteTolerance != null || rule.relativeTolerance != null;
    const allowed = adequate && relativeRule ? Math.max(rule.absoluteTolerance ?? 0,Math.abs(a.value)*(rule.relativeTolerance??0)) : null;
    const capExceeded = adequate && rule.max != null && b.value > rule.max;
    // A fixed epsilon removes binary-rounding noise at a configured boundary.
    const driftExceeded = allowed != null && change-allowed > Math.max(1,Math.abs(b.value))*Number.EPSILON*8;
    const band = adequate ? allowed ?? 0 : null;
    const trend = band == null ? 'unknown' : change > band+Math.max(1,Math.abs(b.value))*Number.EPSILON*8 ? 'worse'
      : change < -band-Math.max(1,Math.abs(b.value))*Number.EPSILON*8 ? 'improved' : 'within-tolerance';
    return {name,unit:name==='missRate' ? 'fraction':'us',baseline:a.value,candidate:b.value,
      baselineSamples:a.n,candidateSamples:b.n,minimumSamples:rule.minimumSamples,
      p99IsObservedMax:name.includes('P99') && Math.min(a.n,b.n)<100,
      change,tolerance:allowed,max:rule.max??null,capExceeded,driftExceeded,trend,
      status:!conditions.comparable ? 'incompatible' : !adequate ? 'insufficient' : capExceeded||driftExceeded ? 'fail':'pass'};
  });
  const decision=!conditions.comparable ? 'incompatible' : checks.some(c=>c.status==='fail') ? 'fail'
    : checks.some(c=>c.status==='insufficient') ? 'insufficient':'pass';
  return {schema:'deadline-lens/quality-result/v1',decision,exitCode:GATE_CODE[decision],conditions,
    source:candidate.source,baselineId:baseline.id,candidateId:candidate.id,baselineSamples:base.count,candidateSamples:current.count,
    checks, methodology:'Nearest-rank quantiles. Absolute limits are hard caps; relative and absolute tolerances apply to drift only.'};
}
function xml(value) {
  return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
}
function description(item) {
  return item.name+' · baseline '+(item.baseline??'—')+' · candidate '+(item.candidate??'—')+' '+item.unit+
    ' · n='+item.baselineSamples+'/'+item.candidateSamples+' · '+item.trend+' · '+item.status+
    (item.p99IsObservedMax ? ' · nearest-rank p99 equals observed max at n<100' : '');
}
export function gateText(result) {
  return ['Quality gate '+result.decision.toUpperCase()+' ('+result.exitCode+') · '+result.source,
    ...result.conditions.reasons, ...result.checks.map(description)].join('\n')+'\n';
}
export function gateJUnit(result) {
  const tests = result.checks.map(item=>{
    const body=xml(description(item));
    const outcome=item.status==='fail' ? '<failure message="Performance threshold exceeded">'+body+'</failure>'
      : item.status==='pass' ? '<system-out>'+body+'</system-out>'
      : '<error type="'+item.status+'" message="'+xml(result.conditions.reasons.join(', ')||description(item))+'">'+body+'</error>';
    return '<testcase classname="DeadlineLens.Quality" name="'+xml(item.name)+'">'+outcome+'</testcase>';
  });
  const count = status => result.checks.filter(item=>item.status===status).length;
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="Deadline Lens quality gate" tests="'+tests.length+
    '" failures="'+count('fail')+'" errors="'+(count('incompatible')+count('insufficient'))+'">'+tests.join('')+'</testsuite>\n';
}

