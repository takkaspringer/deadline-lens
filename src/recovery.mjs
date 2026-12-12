export const RECOVERY_SEQUENCE = ['healthy-reply','send-timeout','child-exited','replacement-ready','reply-resumed'];
export const RECOVERY_SEQUENCE_V2 = ['healthy-reply','stall-entered','send-timeout','fault-detected','child-exited',
  'replacement-forked','replacement-ready','reply-resumed'];
export function recoverySummary(events) {
  if (!Array.isArray(events) || events.length > RECOVERY_SEQUENCE_V2.length) throw new TypeError('Invalid recovery trace.');
  const sequence = events[1]?.kind === 'stall-entered' ? RECOVERY_SEQUENCE_V2 : RECOVERY_SEQUENCE;
  let prior = -1;
  for (const [i,event] of events.entries()) {
    if (!event || event.kind !== sequence[i] || !Number.isSafeInteger(event.atUs) ||
        event.atUs < 0 || event.atUs < prior || event.atUs > 5000000) throw new RangeError('Invalid recovery transition or clock.');
    prior = event.atUs;
  }
  const complete = events.length === sequence.length;
  if (sequence === RECOVERY_SEQUENCE_V2) {
    const times = Object.fromEntries(events.map(event=>[event.kind,event.atUs]));
    const interval = (a,b) => times[a] == null || times[b] == null ? null : times[b] - times[a];
    return { complete, last:events.at(-1)?.kind ?? null, stallToTimeoutUs: interval('stall-entered','send-timeout'),
      timeoutToDetectionUs: interval('send-timeout','fault-detected'),
      observedHealthyToTimeoutUs:interval('healthy-reply','send-timeout'),
      reconnectUs:complete ? interval('replacement-forked','replacement-ready') : null,
      recoveryUs:complete ? interval('send-timeout','reply-resumed') : null };
  }
  return { complete, last:events.at(-1)?.kind ?? null,
    observedHealthyToTimeoutUs:events.length>1 ? events[1].atUs-events[0].atUs:null,
    reconnectUs:complete ? events[3].atUs-events[2].atUs:null,
    recoveryUs:complete ? events[4].atUs-events[1].atUs:null };
}
export function recoveryModel() {
  const events = RECOVERY_SEQUENCE.map((kind,i)=>({kind,atUs:[1000,101000,111000,141000,143000][i]}));
  return {source:'educational-simulation',clock:'simulated-monotonic',events,summary:recoverySummary(events)};
}
