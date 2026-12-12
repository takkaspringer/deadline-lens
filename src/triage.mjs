import { alignInputs, comparability } from './metrics.mjs';

function relativeRank(entries, a, b) {
  const minRelease = run => (run?.samples ?? []).reduce((min,row)=>row.releaseUs==null ? min:Math.min(min,row.releaseUs),Infinity);
  const minA=minRelease(a), minB=minRelease(b);
  const time=entry=>Math.min(entry.a?.releaseUs==null ? Infinity:entry.a.releaseUs-minA,
    entry.b?.releaseUs==null ? Infinity:entry.b.releaseUs-minB);
  return entries.map((entry,index)=>({entry,index,time:time(entry)})).sort((x,y)=>x.time-y.time||x.index-y.index).map(x=>x.entry);
}
function pick(entries, project) {
  let hit=null;
  for (const entry of entries) {
    const choice=project(entry);
    if (choice && (hit===null || choice.value>hit.value)) hit={id:entry.id,...choice};
  }
  return hit;
}
const maxOf = (entry,measure) => {
  const a=measure(entry.a), b=measure(entry.b);
  return a==null && b==null ? null : b==null || a!=null && a>=b ? {value:a,arm:'A'}:{value:b,arm:'B'};
};
function overrun(row) {
  return row?.missed && row.replyAtUs!=null && row.deadlineUs!=null && row.replyAtUs>row.deadlineUs ? row.replyAtUs-row.deadlineUs : null;
}
export function pickSamples(a,b) {
  const entries=relativeRank(alignInputs(a,b),a,b);
  const first=entries.find(e=>e.a?.missed===true||e.b?.missed===true);
  const shared=entries.find(e=>e.a?.missed===true&&e.b?.missed===true);
  const missing=entries.find(e=>[e.a,...(b ? [e.b]:[])].some(row=>
    !row || [row.missed,row.wakeUs,row.ipcUs,row.elapsedUs,row.releaseUs].some(value=>value==null)));
  const canCompare=Boolean(b && comparability(a,b,'ab').comparable);
  const delta=(entry,direction) => {
    if (entry.a?.ipcUs==null || entry.b?.ipcUs==null) return null;
    const value=direction*(entry.b.ipcUs-entry.a.ipcUs);
    return value>0 ? {value,arm:'A/B'}:null;
  };
  return {
    firstMiss:first ? {id:first.id,arm:first.a?.missed ? 'A':'B'}:null,
    maxOverrun:pick(entries,e=>maxOf(e,overrun)),
    maxIPC:pick(entries,e=>maxOf(e,row=>row?.ipcUs)),
    maxWake:pick(entries,e=>maxOf(e,row=>row?.wakeUs)),
    improved:canCompare ? pick(entries,e=>delta(e,-1)):null,
    worsened:canCompare ? pick(entries,e=>delta(e,1)):null,
    sharedMiss:shared ? {id:shared.id,arm:'A/B'}:null,
    missing:missing ? {id:missing.id}:null,
  };
}

