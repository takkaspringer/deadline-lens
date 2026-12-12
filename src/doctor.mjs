import { comparability, summary } from './metrics.mjs';
import { SOURCES } from './model.mjs';

const copy = {
  'capture-loss': [
    'Capture is incomplete', 'The SDK reported lost events or required markers are missing. Unknown outcomes are excluded from the observed miss rate.',
    'Increase fixed buffer capacity or shorten the capture. Verify all input IDs before using these data in CI.', '計測記録に欠落',
    'SDKのマーカーに欠落があるか、必須の観測点がありません。超過率の分母は判定できた入力です。', '固定バッファを増やすか記録を短くし、入力IDを確認してからCIに使います。'],
  'app-error': [
    'Application error markers', 'The external program reported errors for these inputs. The timeline retains the error codes and times.',
    'Check the program’s error paths and repeat under the same settings.', 'アプリケーションエラーの記録',
    '外部プログラムが該当入力でエラーを記録しました。時刻とコードを時系列で確認できます。', '同じ条件でエラー経路を確認し再計測します。'],
  'cpu-treatment': [
    'CPU load changed the observed miss rate', 'The paired schedule and application match. The experiment changed the CPU work budget.',
    'Open a missed input in the loaded run and compare wake and work durations. Reverse run order and repeat.', 'CPU負荷で超過率が変化',
    'アプリと入力時刻は一致し、CPU負荷の条件を変えた実験です。', '負荷条件で超過した入力の起床・処理を比較し、実行順を反転して再測定します。'],
  'cancelled-run': [
    'Measurement stopped early', 'A cancelled or timed-out run cannot qualify as regression evidence.',
    'Preserve the partial samples and repeat with a bounded timeout.', '計測が途中で終了',
    '中止・タイムアウトした実験は性能回帰の合格条件を満たしません。', '途中の標本を保存し、上限時間を設定した上で再実験する。'],
  'residual-wake': [
    'Late wake consumed at least half of the deadline', 'The remaining misses include high wake latency in those same inputs. Check planned release and actual wake before attributing the delay to the IPC server.',
    'Repeat with wake instrumentation and an idle control.', '起床遅延が期限の半分以上を消費',
    '超過が残った同じ入力で起床遅延を観測しました。リリース予定時刻と実際の起床時刻を確認してください。', '起床時刻を記録して負荷ゼロ対照と比較する。'],
  'small-tail': [
    'Small tail sample', 'Below 100 samples, a nearest-rank p99 has fewer than 100 ranks to work with.',
    'Collect repeated runs and report the per-run sample counts.', '末尾統計の標本数',
    '100件未満では最近順位法のp99が少数の上位値に支配されます。', '同条件で再計測し、各回の標本数を残す。'],
  'missing-values': [
    'Incomplete observations', 'Missing values reduce the evidence available for diagnosis.',
    'Check the capture and clock metadata before drawing conclusions.', '観測不足',
    '欠損値があるため原因を絞るための観測が不足しています。', '観測点とクロックの情報を確かめる。'],
  'timeout': [
    'Timeouts', 'The reply was unavailable by the timeout in these samples.',
    'Compare a fault-free run and inspect receive and reply markers.', 'タイムアウト',
    '該当標本ではタイムアウトまでに応答を利用できませんでした。', '対照実験と受信・応答点を確認する。'],
  'transport': [
    'Delivery delay', 'The measured or modeled transport interval consumes part of the deadline.',
    'Use timestamps from one clock domain and compare a local input path.', '配送遅延',
    '計測または模擬した配送区間が期限予算を消費しています。', '同じ時計のタイムスタンプを使い、ローカル入力と比較する。'],
  'queue': [
    'Concurrent requests', 'The server had a request active or pending when these requests were sent.',
    'Compare regular and bursty arrivals at the same average rate.', 'リクエストの滞留',
    '送信時点でサーバーに実行中または保留中の要求がありました。', '平均入力頻度をそろえて平滑入力と集中入力を比べる。'],
  'ipc': [
    'Long IPC interval', 'IPC consumes at least half of the deadline budget in these samples.',
    'Inspect send, receive and reply separately.', 'IPC区間が長い',
    '一部の標本ではIPC区間が期限予算の半分以上を占めています。', '送信、受信、応答の各点を分けて確認する。'],
  'wake': [
    'Late wake', 'Wake delay consumes at least half of the deadline budget.',
    'Hold server work constant and vary scheduler load.', '起床の遅れ',
    '一部の標本では起床遅延が期限予算の半分以上を占めています。', '処理量を固定してスケジューリング負荷を変える。'],
  'work': [
    'Long service', 'Measured or modeled service work consumes at least half the budget.',
    'Inspect work per request with transport and priority held constant.', '処理時間が長い',
    '一部の標本では処理時間が期限予算の半分以上を占めています。', '通信と優先度を固定し、要求ごとの処理に注目する。'],
  'medium-overlap': [
    'Medium-priority overlap', 'A medium-priority interval overlaps the client’s wait before receive.',
    'Repeat with the receiver’s inherited priority toggled.', '中優先度との重なり',
    '受信前のクライアント待ちと中優先度の実行区間が重なっています。', '受信側の優先度継承だけを切り替えて比較する。'],
  'vm': [
    'Virtual environment', 'QEMU adds host scheduling and emulator timing to the setup.',
    'Record QEMU configuration and repeat on the intended target before making timing claims.', '仮想環境',
    'QEMUではホストのスケジューリングとエミュレーションも計測環境の一部です。', 'QEMU条件を記録し、実機の性能判断は対象機で再測定する。'],
  'incompatible': [
    'Conditions differ or are missing', 'The two runs do not isolate the declared experimental change.',
    'Match configuration, environment, clock and input schedule before comparing.', '比較条件の不一致・不足',
    'この2試験では優先度継承の影響を切り分けられません。', '試験条件、環境、時計、入力列をそろえる。'],
  'inheritance': [
    'Compatible with reduced priority inversion', 'Under matched conditions, IPC p99 decreased after the receiver gained inherited priority.',
    'Inspect the paired traces and repeat with the same seed and an idle control.', '優先度逆転の緩和と整合',
    '条件をそろえた比較で、優先度継承側のIPC p99が減少しています。', '同じ入力列と負荷ゼロ対照で繰り返し、時系列も確認する。'],
  'residual': [
    'Deadline misses remain after IPC improves', 'The deadline covers more than the IPC interval. Examine the remaining components.',
    'Check wake latency and transport for the missed sample IDs.', 'IPC改善後も期限超過が残る',
    '期限にはIPC以外の区間も含まれます。残っている区間を調べます。', '該当標本の起床遅延と配送区間を確認する。'],
};
const observationLabels = {
  fixedP99Us:['Fixed-priority IPC p99','固定優先度IPC p99'], inheritedP99Us:['Inherited-priority IPC p99','継承ありIPC p99'],
  inheritedIpcP99Us:['Inherited-priority IPC p99','継承ありIPC p99'], inheritedWakeP99Us:['Inherited-priority wake p99','継承あり起床 p99'],
  inheritedTransportP99Us:['Inherited-priority transport p99','継承あり通信 p99'],
  inheritedDeadlineMisses:['Inherited-priority deadline misses','継承あり期限超過'],
  deadlineUs:['Deadline','期限'], p99Us:['p99','p99'], maxUs:['Maximum','最大'], maxWakeUs:['Maximum wake latency','最大起床遅延'],
  ipcSampleCount:['IPC samples','IPC標本数'], total:['Samples','標本数'], timeouts:['Timeouts','タイムアウト'],
  deadlineMisses:['Deadline misses','期限超過'], maximumQueueDepth:['Maximum queue depth','最大キュー深度'],
  overlapCount:['Overlapping samples','重なりのある標本数'], sameInputCount:['Matching misses','該当入力数'],
  differences:['Difference','比較条件の差'], emulator:['Emulator','エミュレーター'], status:['Run status','実験状態'],
  completedOutcomes:['Known deadline outcomes','判定できた標本数'],
};
export function doctorObservation(finding, locale = 'en') {
  return Object.entries(finding.observation).map(([key,value]) => {
    const label=observationLabels[key]?.[locale==='ja' ? 1 : 0] ?? key;
    const measured=typeof value==='number' && key.endsWith('Us') ? (value/1000).toFixed(3)+' ms' : value;
    return label+' · '+(Array.isArray(measured) ? measured.join(' / ') : measured??'—');
  });
}
export function doctorText(code, locale = 'en') {
  const text = copy[code], offset = locale === 'ja' ? 3 : 0;
  return { title: text[offset], interpretation: text[offset + 1], next: text[offset + 2] };
}
export function diagnose(run) {
  const finding = [];
  const stats = summary(run);
  const margin = run.settings.deadlineUs ?? null;
  const record = (code, severity, rows, observation, count = rows.length) => {
    finding.push({ code, severity, count, sampleIds: rows.slice(0, 30).map(s => s.id), observation });
  };
  const sdk = run.instrumentation;
  if (sdk && stats.status !== 'complete') record('capture-loss','warning', run.samples.filter(s=>s.missed === null),
    { droppedMarkers:sdk.dropped, completedOutcomes:stats.outcomeCount, total:stats.count });
  else if (stats.status !== 'complete') record('cancelled-run','warning',run.samples.filter(s=>s.cancelled),
    { status:stats.status,completedOutcomes:stats.outcomeCount },stats.cancellations);
  const periodic = sdk?.profile === 'periodic';
  const tail = stats.metrics[periodic ? 'workUs' : 'ipcUs'].n;
  if (tail < 100) record('small-tail', 'note', [], { [periodic ? 'workSamples' : 'ipcSampleCount']: tail }, tail);
  const gaps = run.samples.filter(s => s.missed === null || s.wakeUs === null || (!periodic && s.ipcUs === null) || s.workUs === null);
  if (gaps.length) record('missing-values', 'warning', gaps, { total: stats.count });
  const timeouts = run.samples.filter(s => s.timeout);
  if (timeouts.length) record('timeout', 'high', timeouts, { timeouts: stats.timeouts, deadlineMisses: stats.misses });
  if (sdk) {
    const failures = run.samples.filter(s => s.failed);
    if (failures.length) record('app-error', 'high', failures, { total: failures.length });
  }
  for (const [code, field] of [['transport', 'transportUs'], ['ipc', 'ipcUs'], ['wake', 'wakeUs'], ['work', 'workUs']]) {
    if (margin === null) break;
    const relevant = run.samples.filter(s => s[field] !== null && s[field] >= margin / 2);
    if (relevant.length) record(code, relevant.some(s => s.missed) ? 'high' : 'warning', relevant,
      { deadlineUs: margin, p99Us: stats.metrics[field].p99, maxUs: stats.metrics[field].max });
  }
  const queues = run.samples.filter(s => s.queueDepth > 0);
  if (queues.length) record('queue', 'warning', queues, { maximumQueueDepth: stats.maximumQueueDepth });
  const medium = run.samples.flatMap(row => row.events.filter(event => event.kind === 'running' && event.lane === 'middle'
    && (event.basis === 'observed' || event.basis === 'simulated')));
  const ordered = medium.sort((a, b) => a.at - b.at);
  let at = 0, latestEnd = -1;
  const receiving = run.samples.filter(s => s.sendAtUs !== null && s.receiveAtUs > s.sendAtUs)
    .sort((a, b) => a.receiveAtUs - b.receiveAtUs);
  const overlaps = receiving.filter(s => {
    while (at < ordered.length && ordered[at].at < s.receiveAtUs) {
      latestEnd = Math.max(latestEnd, ordered[at].end ?? ordered[at].at);
      at++;
    }
    return latestEnd > s.sendAtUs;
  });
  if (overlaps.length) record('medium-overlap', 'warning', overlaps, { overlapCount: overlaps.length });
  const target = run.environment.emulator ?? run.environment.target;
  if (/qemu/i.test(target ?? '')) record('vm', 'note', [], { emulator: target }, 0);
  return { source: run.source, label: SOURCES[run.source], finding };
}
export function diagnosePair(a, b) {
  const match = comparability(a, b, 'ab');
  if (!match.comparable) return [{ code: 'incompatible', severity: 'warning', count: match.reasons.length,
    sampleIds: [], observation: { differences: match.reasons } }];
  const first = summary(a), last = summary(b), before = first.metrics.ipcUs.p99, after = last.metrics.ipcUs.p99;
  if (a.instrumentation?.factor === 'cpu-load' && a.settings.loadUs !== b.settings.loadUs &&
      first.status === 'complete' && last.status === 'complete' && first.missRate !== last.missRate) {
    const name = a.settings.loadUs > b.settings.loadUs ? 'A' : 'B';
    const misses = (name === 'A' ? a : b).samples.filter(row => row.missed);
    return [{ code: 'cpu-treatment', severity: 'warning', arm: name, count: misses.length, sampleIds: misses.slice(0,30).map(s=>s.id),
      observation: { aMisses:first.misses, bMisses:last.misses, aWorkP99Us:first.metrics.workUs.p99, bWorkP99Us:last.metrics.workUs.p99 } }];
  }
  if (before === null || after === null || before <= after * 1.15 || first.status !== 'complete' || last.status !== 'complete' || first.metrics.ipcUs.n !== first.count || last.metrics.ipcUs.n !== last.count) return [];
  const improved = { code: 'inheritance', severity: 'note', count: last.metrics.ipcUs.n, sampleIds: [],
    observation: { fixedP99Us: before, inheritedP99Us: after } };
  const residual = b.samples.filter(sample => sample.missed);
  const lateWake = residual.filter(s=>s.wakeUs != null && (s.deadlineUs == null || s.releaseUs == null ? b.settings.deadlineUs != null && s.wakeUs >= b.settings.deadlineUs/2 :
    s.wakeUs >= (s.deadlineUs-s.releaseUs)/2));
  const wakeFinding = lateWake.length ? [{code:'residual-wake',severity:'warning',count:lateWake.length,
    sampleIds:lateWake.slice(0,30).map(s=>s.id),observation:{maxWakeUs:Math.max(...lateWake.map(s=>s.wakeUs)),sameInputCount:lateWake.length}}] : [];
  return residual.length ? [improved, { code: 'residual', severity: 'warning', count: residual.length,
    sampleIds: residual.slice(0, 30).map(sample => sample.id),
    observation: { inheritedDeadlineMisses: last.misses, inheritedWakeP99Us: last.metrics.wakeUs.p99,
      inheritedIpcP99Us: after, inheritedTransportP99Us: last.metrics.transportUs.p99 } }, ...wakeFinding] : [improved];
}

