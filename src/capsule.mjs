import { importRuns } from './adapter.mjs';
import { analysisFor } from './evidence.mjs';
import { validatePolicy, qualityGate } from './quality.mjs';
import { VERSION } from './model.mjs';

export const CAPSULE_SCHEMA='deadline-lens/experiment-capsule/v1';
export const SOURCE_BYTE_LIMIT=5000000;
const utf8 = new TextEncoder();
function stable(value) {
  if (Array.isArray(value)) return '['+value.map(stable).join(',')+']';
  if (value && typeof value==='object') return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
export async function sha256Text(value) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 is unavailable here. Use the local Node CLI.');
  const bytes = await globalThis.crypto.subtle.digest('SHA-256',utf8.encode(value));
  return Array.from(new Uint8Array(bytes), x=>x.toString(16).padStart(2,'0')).join('');
}
function parseOriginal(originalText) {
  if (typeof originalText!=='string' || utf8.encode(originalText).length>SOURCE_BYTE_LIMIT) throw new TypeError('Invalid capsule original bytes.');
  return importRuns(JSON.parse(originalText.replace(/^\uFEFF/,'')));
}
function budgetEvaluation(pair, policy) {
  if (policy==null) return null;
  const source=pair.b??pair.a;
  // Self comparison exposes hard caps and coverage. Drift is only meaningful with an external baseline.
  return {mode:'hard-caps-and-coverage',result:qualityGate(source,source,policy)};
}
export async function makeCapsule(originalText, config=null) {
  const pair=parseOriginal(originalText);
  const policy=config==null ? null : validatePolicy(config);
  const digest=await sha256Text(originalText);
  const meta={
    creatorVersion:VERSION,
    runIds:[pair.a,pair.b].filter(Boolean).map(run=>run.id),
    sources:[pair.a,pair.b].filter(Boolean).map(run=>run.source),
    capture:{
      fields:['environment','softwareVersion','startedAt','endedAt','settings','samples'],
      distribution:'Original input is embedded byte-for-byte as UTF-8.',
    },
    reproduction:'Recompute analysis from embedded raw data. For native timing, repeat on the matched authorized QNX target.',
    constraints:'Observed timing is specific to the source and environment. SHA-256 checks integrity, not authenticity.',
  };
  const analysis=analysisFor(pair);
  const payload={schema:CAPSULE_SCHEMA,originalText,originalSha256:digest,meta,policy,analysis,
    withinCapsuleBudget:budgetEvaluation(pair,policy)};
  return {...payload,manifestSha256:await sha256Text(stable(payload))};
}
export async function verifyCapsule(capsule) {
  if (!capsule || typeof capsule!=='object' || Array.isArray(capsule) || capsule.schema!==CAPSULE_SCHEMA ||
      !['meta','policy','analysis','withinCapsuleBudget'].every(key=>Object.hasOwn(capsule,key)) ||
      Object.keys(capsule).sort().join(',')!==['analysis','manifestSha256','meta','originalSha256','originalText','policy','schema','withinCapsuleBudget'].join(',') ||
      ![capsule.originalSha256,capsule.manifestSha256].every(value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)))
    throw new TypeError('Unknown or incomplete experiment capsule.');
  const {manifestSha256,...payload}=capsule;
  if (typeof payload.originalText!=='string' || utf8.encode(payload.originalText).length>SOURCE_BYTE_LIMIT)
    throw new TypeError('Invalid capsule original bytes.');
  if (await sha256Text(payload.originalText)!==payload.originalSha256) throw new Error('Capsule original SHA-256 mismatch.');
  if (await sha256Text(stable(payload))!==manifestSha256) throw new Error('Capsule manifest SHA-256 mismatch.');
  const pair=parseOriginal(payload.originalText);
  const policy=payload.policy===null ? null:validatePolicy(payload.policy);
  const analysis=analysisFor(pair);
  const withinCapsuleBudget=budgetEvaluation(pair,policy);
  if (stable(analysis)!==stable(payload.analysis) || stable(withinCapsuleBudget)!==stable(payload.withinCapsuleBudget))
    throw new Error('Capsule derived results differ from the current analysis.');
  const runs=[pair.a,pair.b].filter(Boolean);
  if (!payload.meta || stable(payload.meta.runIds)!==stable(runs.map(run=>run.id)) ||
      stable(payload.meta.sources)!==stable(runs.map(run=>run.source))) throw new Error('Capsule provenance metadata is inconsistent.');
  return {pair,analysis,policy,withinCapsuleBudget,originalSha256:payload.originalSha256,manifestSha256};
}

