import { doctorText, diagnose, diagnosePair, doctorObservation } from './doctor.mjs';
import { compareRuns, METRICS, summary } from './metrics.mjs';
import { SOURCES } from './model.mjs';

const names = {
  elapsedUs: ['End-to-end', '全体応答'], wakeUs: ['Wake latency', '起床遅延'], ipcUs: ['IPC response', 'IPC応答'],
  workUs: ['Server work', 'サーバー処理'], jitterUs: ['Interval jitter', '間隔ジッター'],
  transportUs: ['Transport interval', '配送区間'], queueWaitUs: ['Wait before receive', '受信前待ち'],
};
export const metricName = (key, locale = 'en') => names[key]?.[locale === 'ja' ? 1 : 0] ?? key;
export const escapeHtml = value => String(value ?? '—').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = value => value === null ? '—' : (value / 1000).toFixed(3);
const cell = value => {
  const raw = value == null ? '' : String(value);
  const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
};
export function csv(...runs) {
  const head = ['run_id', 'source', 'clock', 'unit', 'inherit', 'sample_id', 'input_id', 'run_status', 'cancelled', 'releaseUs', 'deadlineUs',
    'replyAtUs', ...METRICS, 'queueDepth', 'timeout', 'missed', 'fault'];
  const lines = [head.join(',')];
  for (const run of runs) for (const s of run.samples) lines.push(
    [run.id, run.source, run.clock, 'us', run.settings.inherit, s.id, s.inputId, run.status, s.cancelled, s.releaseUs, s.deadlineUs, s.replyAtUs,
      ...METRICS.map(field => s[field]), s.queueDepth, s.timeout, s.missed, s.fault].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}
export function buildReport(a, b = null, locale = 'en', gate = null) {
  const t = (en, ja) => locale === 'ja' ? ja : en;
  const h = escapeHtml;
  const entries = b ? [a, b] : [a];
  const value = (en, ja) => h(t(en, ja));
  const rows = entries.map((run, i) => {
    const s = summary(run);
    const metadata = [
      [t('Source', '出所'), SOURCES[run.source]], [t('Clock', '時計'), run.clock], [t('Status','状態'), run.status],
      [t('Schema','スキーマ'),run.captureSchema ?? run.schema],
      [t('Software version', 'ソフトウェア版'), run.softwareVersion], [t('Started (UTC)', '開始（UTC）'), run.startedAt],
      [t('Ended (UTC)', '終了（UTC）'), run.endedAt], [t('Sample count', '標本数'), s.count],
      [t('Outcome coverage', '期限判定の取得数'), s.outcomeCount + '/' + s.count],
      [t('Deadline misses', '期限超過'), s.misses + '/' + s.outcomeCount + (s.missRate === null ? '' : ' (' + (s.missRate * 100).toFixed(1) + '%)')],
      [t('Timeouts observed', '観測したタイムアウト'), s.timeouts],
      ...(run.instrumentation ? [[t('Instrumented task','計測タスク'), run.instrumentation.task],
        [t('Event count / dropped','イベント数 / 欠落'), run.instrumentation.eventCount + ' / ' + run.instrumentation.dropped]] : []),
      ...Object.entries(run.environment),
    ];
    return '<section><h2>' + String.fromCharCode(65 + i) + ' · ' + h(run.id) + '</h2><dl>' +
      metadata.map(([key, v]) => '<dt>' + h(key) + '</dt><dd>' + h(v) + '</dd>').join('') +
      '</dl><h3>' + value('Settings', '実験条件') + '</h3><pre>' + h(JSON.stringify(run.settings, null, 2)) +
      '</pre><table><thead><tr><th>' + value('Metric (ms)', '指標（ms）') + '</th><th>n</th><th>' + value('Mean', '平均') +
      '</th><th>p50</th><th>p95</th><th>p99</th><th>' + value('Max', '最大') + '</th></tr></thead><tbody>' +
      METRICS.map(key => {
        const m = s.metrics[key];
        return '<tr><th scope="row">' + h(metricName(key, locale)) + '</th><td>' + m.n + '</td>' +
          ['mean', 'p50', 'p95', 'p99', 'max'].map(field => '<td>' + num(m[field]) + '</td>').join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      (s.missRate === null ? '' : '<p>' + value('Miss rate', '期限超過率') + ' <meter min="0" max="100" value="' +
        (100 * s.missRate) + '">' + (100 * s.missRate) + '%</meter></p>') +
      findingsHtml(diagnose(run).finding, locale) + '</section>';
  });
  const comparison = b ? compareRuns(a,b,'ab') : null;
  const treatment = a.instrumentation?.factor === 'cpu-load' ? value('Matched declared conditions except the CPU budget.', 'CPU負荷予算以外の申告条件が一致。') :
    a.settings.inherit === false && b?.settings.inherit === true ? value('Same declared settings except inheritance.', '申告された条件は優先度継承の有無以外が一致。') :
    value('Matched declared conditions for the selected experiment.', '選択した実験の申告条件が一致。');
  const gateHtml = gate ? '<section><h2>' + value('Quality gate', '性能品質ゲート') + '</h2><p>' + h(gate.decision) + ' · ' + h(gate.exitCode) +
    '</p><p>' + h(gate.baselineId) + ' → ' + h(gate.candidateId) + '</p><ul>' +
    gate.checks.map(check => '<li>' + h(check.name + ' · ' + check.status + ' · n=' + check.candidateSamples) + '</li>').join('') + '</ul></section>' : '';
  const graph = entries.map((run,i) => {
    const s=summary(run);
    return '<div><strong>'+String.fromCharCode(65+i)+'</strong> ' +
      (s.missRate == null ? '—' : '<meter min="0" max="1" value="'+s.missRate+'"></meter> '+(s.missRate*100).toFixed(1)+'%') +
      ' · '+s.misses+'/'+s.outcomeCount+'</div>';
  }).join('');
  return '<!doctype html><html lang="' + (locale === 'ja' ? 'ja' : 'en') + '"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Deadline Lens report</title><style>' +
    'body{font:16px/1.55 system-ui,sans-serif;color:#173247;background:#fff;margin:clamp(1rem,4vw,3rem) auto;max-width:74rem;padding:0 1rem}' +
    'h1,h2,h3{line-height:1.15}section{border-top:2px solid #a8bfcc;margin-top:1.5rem;padding-top:.5rem}' +
    'dl{display:grid;grid-template-columns:minmax(7rem,1fr) minmax(0,2.1fr);gap:.28rem .8rem;max-width:54rem}dt{font-weight:700}dd{margin:0;overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#edf4f7;padding:1rem}table{border-collapse:collapse;width:100%}' +
    'th,td{padding:.3rem;text-align:left;border-bottom:1px solid #cad6df}li{margin-bottom:1rem}meter{width:15rem;max-width:100%}' +
    'meter::-webkit-meter-optimum-value{background:#bb622d}meter::-moz-meter-bar{background:#bb622d}header svg{vertical-align:middle}header{border-bottom:3px solid #173247}figure{margin:1rem 0}figure>div{padding:.2rem 0}figcaption{font-weight:700}' +
    '@page{size:A4;margin:14mm}@media print{body{font-size:10pt;margin:0;padding:0}tr,li,figure{break-inside:avoid}thead{display:table-header-group}h2,h3{break-after:avoid}}</style></head><body>' +
    '<header><h1><svg width="32" height="28" viewBox="0 0 32 28" aria-hidden="true"><path fill="#173247" d="M1 1h30v26H1z"/><path fill="#5ee4db" d="M7 22v-6h4v6zm7 0V12h4v10z"/><path fill="#ffac6c" d="M21 22V6h4v16z"/></svg> Deadline Lens — Real-Time Sports Lab</h1></header><p><strong>' +
    h(entries.map(run => SOURCES[run.source]).filter((s, i, all) => all.indexOf(s) === i).join(' / ')) +
    '</strong></p><figure><figcaption>'+value('Deadline miss rate by condition','条件別の期限超過率')+'</figcaption>'+graph+'</figure>' + rows.join('') + (comparison ? '<section><h2>' + value('Paired comparison', '同一条件の比較') +
    '</h2><p>' + (comparison.comparable ? treatment
      : value('Comparison conditions are incomplete or different.', '比較条件に欠損または差があります。')) +
    '</p>' + (comparison.reasons.length ? '<p>' + h(comparison.reasons.join(', ')) + '</p>' : '') +
    findingsHtml(diagnosePair(a, b), locale) + '</section>' : '') + gateHtml +
    '<section><h2>' + value('Reproduction and limits', '再現方法と制約') + '</h2><p>' +
    value('Preserve the source JSON, replay using the same settings and seed, and compare within one clock domain. Simulation is educational. Imported provenance depends on the supplied data. Nearest-rank p99 at n below 100 equals the largest observation. QEMU does not guarantee physical-target timing.',
      '元JSONを保管し、同じ条件とシードで再実行します。時計をまたいだ時刻差は使いません。模擬は教育用です。インポートの出所は提供データに依存します。最近順位法では100未満のp99が観測最大値になります。QEMUの結果は物理実機の性能を保証しません。') +
    '</p></section><footer>Created by Kato / 果糖</footer></body></html>';
}
function findingsHtml(findings, locale) {
  const ja = locale === 'ja';
  return findings.length ? '<h3>' + (ja ? '診断' : 'Diagnostic findings') + '</h3><ol>' + findings.map(item => {
    const words = doctorText(item.code, locale);
    return '<li><strong>' + escapeHtml(words.title) + '</strong><p>' + escapeHtml(words.interpretation) +
      '</p><p>' + (ja ? '根拠' : 'Observation') + ' · ' + escapeHtml(doctorObservation(item,locale).join(' / ')) + '</p>' +
      (item.sampleIds.length ? '<p>' + (ja ? '対象入力番号' : 'Input ordinals') + ' · ' + escapeHtml(item.sampleIds.join(', ')) + '</p>' : '') + '<p>' +
      (ja ? '次の実験' : 'Next experiment') + ' · ' + escapeHtml(words.next) + '</p></li>';
  }).join('') + '</ol>' : '';
}

