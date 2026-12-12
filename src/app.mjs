import { DEFAULTS, LIMITS, PRESETS, SOURCES, preset, simulatePair } from './model.mjs';
import { normalizeRun, summary, compareRuns, METRICS, alignInputs, inputKey } from './metrics.mjs';
import { importRuns } from './adapter.mjs';
import { CAPSULE_SCHEMA, SOURCE_BYTE_LIMIT, makeCapsule, verifyCapsule } from './capsule.mjs';
import { HEAT_LOAD, HEAT_DEADLINE, simulateHeatmap } from './heatmap.mjs';
import { pickSamples } from './triage.mjs';
import { POLICY_SCHEMA, qualityGate } from './quality.mjs';
import { diagnose, diagnosePair, doctorText, doctorObservation } from './doctor.mjs';
import { metricName, csv, buildReport } from './report.mjs';
import { mountTwins, mountExhibit, mountDemo } from './extras-ui.mjs';
import { connectNative } from './live.mjs';
import { recoverySummary } from './recovery.mjs';

const $ = id => document.getElementById(id);
const strings = {
  lab: '開発ラボ', twins: '学習センター', exhibit: '展示モード', demo: '審査員デモ', disconnected: 'QNX 未接続',
  headline: '速さだけでは、間に合わない。', lead: 'QNXの期限超過を再現し、原因を調べ、次のビルドの性能悪化を検出します。',
  review: '提出資料・進捗 ↗', labTitle: '障害注入ラボ・模擬', import: 'JSON 読込', run: 'A/B を実行', preset: 'シナリオ',
  period: '周期 (ms)', deadline: '期限 (ms)', load: 'CPU負荷 (ms)', count: '標本数', policy: 'スケジューラー',
  advanced: '詳細な実験条件', service: '処理時間 (ms)', cadence: 'N入力ごとに負荷', timeout: 'タイムアウト (ms)',
  input: '入力パターン', regular: '一定間隔', bursty: '集中', seed: 'ランダムシード', quantum: 'RR量子 (ms)', fault: '障害',
  none: 'なし', delay: '遅延', drop: '入力欠落', duplicate: '重複', reorder: '順序の異常', long: '処理時間増加', spike: '負荷集中',
  faultEvery: 'N入力ごとに発生', faultSize: '障害時間 (ms)', highPriority: 'クライアント優先度', midPriority: '負荷優先度',
  lowPriority: 'サーバー優先度', compare: 'A/B 比較', idleControl: '負荷ゼロの対照実験', report: '印刷用レポート',
  microscope: '時間の顕微鏡', traceExplain: '選択した標本のリリースが起点です。破線は待機やブロックを示します。',
  previous: '戻る', slow: 'スロー再生', pause: '一時停止', next: '次へ', sample: '標本', firstMiss: '最初の超過',
  maxDelay: '最大遅延箇所', zoom: '拡大率', unit: '単位', rules: '観測値からルールに沿って次の実験を提案します。',
  regression: '性能回帰と出力', regAbout: 'ベースライン比較は出所、継承設定、負荷・入力条件、時計をそろえます。',
  ipcCap: 'IPC p99 上限 (ms)', wakeCap: '起床 p99 上限 (ms)', maxCap: '全体最大 上限 (ms)', missCap: '期限超過率 上限 (%)',
  historyTitle:'以前のr2報告に基づくQNX 8.0の事例', historyLoad:'12 ms負荷・10 ms期限では、3回の各24標本で24/24件から0/24件へ。無負荷では両条件とも0/24件でした。',
  historyRelay:'別の2入力リレーではIPC p99が12.422 msから0.260 msに短縮しても、両条件で2件とも期限超過しました。残った遅れは起床遅延から調べます。',
  historyCaveat:'r2の保存済み生ログで照合した事例です。数値は該当するQEMU構成での観測結果です。',
  startJudge:'審査員デモを開始', openLab:'開発ラボを開く', playArena:'スポーツアリーナで遊ぶ',
  capsuleIntro:'生データと集計結果を共有し、SHA-256で照合できます。', capsuleSave:'Capsuleを保存', capsuleLoad:'検証して開く',
  triageTitle:'重要な入力を選ぶ', triageGo:'入力を調べる',
  heatmapIntro:'SIMULATION · 各条件24入力、周期20 ms。Aは固定優先度、Bは優先度継承あり。', heatmapRun:'16条件を模擬計算',
  heatmapMetric:'セル内の指標', heatmapMiss:'期限超過率', heatmapIPC:'IPC p95', heatmapWake:'起床遅延 p95', heatmapMax:'全体遅延の最大',
  guideIntro:'選んだ負荷で2回実験し、遅れた入力を同じIDで追跡します。', guidedRun:'模擬シナリオを診断',
  guidedTrace:'同じ入力を観察', guidedDoctor:'診断を読む', guidedSave:'継承ありを基準に保存', guidedDownload:'基準JSONを保存',
  exportPolicy:'性能基準JSONを保存', candidate: '比較候補', saveBase: 'ベースラインを保存', checkBudget: '予算と回帰を判定',
  nativeControls:'QNXの実測条件', nativeLoad:'優先度逆転・CPU負荷12 ms', nativeIdle:'負荷ゼロ対照',
  nativeRun:'ライブQNXで診断', nativeCancel:'QNX実験を中止', nativeReconnect:'QNXに再接続',
  nativeHeatmap:'QNXで6条件を計測', recordedRun:'保存済みQNXの比較を開く',
  recordedHeatmap:'保存済みQNXの6条件を開く',
  recoveryIntro:'専用のQNX子サーバーでタイムアウトを発生させ、再起動後の初回応答まで計測します。',
  nativeRecovery:'QNXで復旧を計測', recordedRecovery:'復旧の実測記録を開く',
  analyzeApp:'自分のQNXプログラムを分析', presentation:'プレゼンテーション表示', labCard:'QNXで期限超過を再現し、対策を比較します。',
  sdkCard:'自作のC/C++プログラムを計測し、ログを分析します。', arenaCard:'リレーを遊び、同じ入力をQNXで比較します。',
  learningCard:'Codelab、ロボット教材、搬送教材で学びます。', sdkIntro:'QNXの実測例または自分の計測ファイルを開きます。出所と時計を明示します。',
  sensorPair:'周期センサーの実測を比較', ipcPair:'IPCサービスの実測を比較', importSdk:'SDK JSONを1〜2件読み込む',
  instrumentSteps:'プログラムに計測を追加', stepSdk:'deadline_lens.h と deadline_lens.c をQNXビルドに追加します。',
  stepEvents:'固定容量を確保し、予定時刻、期限、開始・終了、IPCイベントを記録します。', stepExport:'QNX 8.0で実行し、計測終了後にJSONを出力します。',
  stepAnalysis:'読み込んで超過した入力を確認し、比較可能な基準を保存します。', copySnippet:'計測コードをコピー', sdkGuide:'API・ビルド手順', sdkSample:'検証済みのセンサーソース',
};
const initialText = new Map([...document.querySelectorAll('[data-t]')].map(el => [el, el.textContent]));
let locale = 'en', pair, aligned = [], guided = false, selected = 0, playing = 0, baseline, zoom = 1;
let original = null, sourcePolicy = null, importRevision = 0, heatCells = new Map(), important = {};
let livePair = false, runningNative = false, stopNative = false, heatSource = 'model';
let lastGate = null;
const tr = (en, ja) => locale === 'ja' ? ja : en;
const msFields = ['periodUs', 'deadlineUs', 'loadUs', 'serviceUs', 'timeoutUs', 'delayUs', 'quantumUs'];
const fields = Object.keys(DEFAULTS).filter(key => key !== 'inherit');
const form = $('config'), label = Object.fromEntries(fields.map(key => [key, form.elements.namedItem(key)]));
const l = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const fmt = (x, digits = 3) => x == null ? '—' : (x / 1000).toFixed(digits);
const typeName = (run, key) => run?.instrumentation?.factor === 'cpu-load' ? key + ' · ' + tr('CPU budget', 'CPU負荷') + ' ' + fmt(run.settings.loadUs,0) + ' ms'
  : (!run || run.settings.inherit == null) ? key + ' · ' + tr('Mode unspecified', 'モード未指定')
  : key + ' · ' + (run.settings.inherit ? tr('Priority inheritance', '優先度継承あり') : tr('Fixed priority', '固定優先度'));
const sourceLabel = run => run.source === 'educational-simulation' ? tr('SIMULATION · EDUCATIONAL MODEL', 'SIMULATION · 教育用模擬')
  : livePair && (pair?.a === run || pair?.b === run) ? 'LIVE QNX · ' + run.environment.qnxVersion
  : run.source === 'recorded-qnx' ? 'RECORDED QNX · ' + (run.environment.qnxVersion ?? '—') : SOURCES[run.source];
const svgNs = 'http://www.w3.org/2000/svg';
function svg(tag, properties) {
  const node = document.createElementNS(svgNs, tag);
  for (const [key, value] of Object.entries(properties)) node.setAttribute(key, value);
  return node;
}
function failure(message) { $('error').textContent = message ?? ''; $('error').hidden = !message; }
function show(id) {
  document.body.dataset.view = id;
  for (const name of ['lab', 'sdk', 'twin', 'exhibit', 'demo']) {
    $(name + 'View').hidden = name !== id;
    $(name + 'Tab').setAttribute('aria-pressed', String(name === id));
  }
  if (id !== 'lab') stop();
  if (id !== 'demo') demo.pause();
  if (id !== 'exhibit') exhibit.reset();
  refreshHeader();
}
function refreshHeader() {
  const active = !$('exhibitView').hidden ? tr('HOST-SIDE TEST · BROWSER SCORING','HOST-SIDE TEST · ブラウザ採点')
    : !$('sdkView').hidden ? tr('READY TO IMPORT','読み込み待ち')
    : $('labView').hidden || !pair ? tr('SIMULATION · EDUCATIONAL MODEL','SIMULATION · 教育用模擬')
    : pair.b && pair.a.source !== pair.b.source ? tr('MIXED DATA SOURCES','出所が混在') : sourceLabel(pair.a);
  $('source').textContent = active;
  const connection = live.state?.status === 'ready' ? tr('QNX connected', 'QNX接続済み') :
    live.state?.status === 'starting' ? tr('QNX starting', 'QNX起動中') : tr('QNX disconnected','QNX未接続');
  $('qnxDevice').textContent = connection;
  $('stickySource').textContent = active + ' · ' + connection;
  $('stickySource').classList.toggle('recorded',!!pair && !$('labView').hidden && [pair.a,pair.b].some(run => run?.source==='recorded-qnx'));
}
const live = connectNative(updateLiveControls);
function updateLiveControls() {
  if (!live.available) return;
  const state = live.state;
  $('nativeControls').hidden = false;
  $('nativeHeatmap').hidden = false;
  $('nativeRecovery').hidden = false;
  for (const button of ['nativeRun', 'nativeHeatmap', 'nativeRecovery']) {
    $(button).disabled = runningNative || state.status !== 'ready' || state.busy || state.playing;
  }
  $('nativeCancel').disabled = !runningNative || stopNative;
  $('nativeReconnect').disabled = state.status !== 'disconnected';
  refreshHeader();
}
function openRaw(raw, measuredNow = false) {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
  const data = importRuns(JSON.parse(text.replace(/^\uFEFF/, '')));
  setPair(data.a, data.b, Boolean(data.b), text, null, measuredNow);
  return data;
}
async function nativeRun(sweep = false, quick = false) {
  if (runningNative) return;
  runningNative = true; stopNative = false; updateLiveControls(); failure();
  const status = sweep ? $('heatmapStatus') : $('nativeStatus');
  const started = tr('Measuring both arms on QNX…', 'QNXで両条件を計測中…');
  status.textContent = started;
  $('nativeStatus').textContent = started;
  try {
    if (sweep) {
      heatSource = 'live'; heatCells = new Map(); renderHeatmap();
      const cells = [8000, 10000, 15000].flatMap(deadlineUs => [0, 12000].map(loadUs => ({ deadlineUs, loadUs })));
      for (const [index, config] of cells.entries()) {
        if (stopNative) break;
        status.textContent = `LIVE QNX · ${index + 1}/${cells.length}`;
        const raw = await live.compare({ ...config, periodUs: 10000, count: 24,
          order: index % 2 ? 'inherit-first' : 'fixed-first' });
        if (!raw) break;
        const data = importRuns(raw);
        heatCells.set(`${config.deadlineUs}:${config.loadUs}`, { a: summary(data.a), b: summary(data.b),
          pair: data, raw: JSON.stringify(raw, null, 2), live: true });
        renderHeatmap();
      }
    } else {
      const raw = await live.compare({ periodUs: 10000, deadlineUs: 10000, loadUs: Number($('nativeScenario').value),
        count: quick ? 24 : Number($('nativeCount').value), order: 'fixed-first' });
      if (raw) openRaw(raw, true);
    }
    status.textContent = stopNative ? tr('Cancelled. QNX reconnects automatically.', '中止しました。QNXに自動で再接続します。') :
      sweep ? tr(`${heatCells.size} QNX cells measured. Remaining cells are unmeasured.`, `QNXで${heatCells.size}条件を実測しました。残りは未計測です。`) :
      tr('QNX comparison complete. Inspect the matched inputs and check the performance gate.', 'QNX実測が完了しました。同じ入力の観察と性能ゲートを実行できます。');
  } catch (error) { status.textContent = error.message; }
  finally {
    if (sweep) $('nativeStatus').textContent = status.textContent;
    runningNative = false; updateLiveControls();
  }
}
$('nativeRun').onclick = () => void nativeRun();
$('nativeHeatmap').onclick = () => void nativeRun(true);
$('nativeCancel').onclick = async () => {
  stopNative = true; updateLiveControls();
  try { await live.cancel(); } catch (error) { $('nativeStatus').textContent = error.message; }
};
$('nativeReconnect').onclick = async () => {
  try { await live.reconnect(); } catch (error) { $('nativeStatus').textContent = error.message; }
};
async function recording(name) {
  const embedded = $('embedded-' + name);
  if (embedded) return embedded.textContent;
  const response = await fetch('./evidence/' + name + '.json');
  if (!response.ok) throw new Error(tr('Recording unavailable.', '記録を読み込めません。'));
  return response.text();
}
async function openRecorded() {
  try { openRaw(await recording('recorded-qnx')); } catch (error) { failure(error.message); }
}
$('recordedRun').hidden = false;
$('recordedRun').onclick = openRecorded;
$('recordedHeatmap').onclick = async () => {
  if (runningNative) return;
  try {
    const datasets = JSON.parse(await recording('recorded-heatmap'));
    const cells = new Map();
    for (const raw of datasets) {
      const data = importRuns(raw), { deadlineUs, loadUs } = data.a.settings;
      cells.set(`${deadlineUs}:${loadUs}`, { a:summary(data.a), b:summary(data.b), pair:data, raw:JSON.stringify(raw,null,2) });
    }
    heatCells = cells; heatSource = 'recorded'; renderHeatmap();
    $('heatmapStatus').textContent = tr('Six archived QNX conditions. Select a cell to inspect the measured inputs.', '保存済みのQNX実測6条件です。セルを開いて入力を確認できます。');
  } catch (error) { $('heatmapStatus').textContent = error.message; }
};
async function openSdkRecording(name) {
  try {
    openRaw(await recording(name));
    show('lab'); focusSection('compareTitle');
  } catch (error) { $('sdkStatus').textContent = error.message; }
}
$('sdkSensor').onclick = () => void openSdkRecording('sdk-sensor-pair');
$('sdkIpc').onclick = () => void openSdkRecording('sdk-ipc-pair');
$('sdkImport').onclick = () => $('sdkInput').click();
$('sdkInput').onchange = async event => {
  const files = [...event.target.files]; event.target.value = '';
  if (!files.length) return;
  const revision = ++importRevision;
  try {
    if (files.length > 2 || files.reduce((total, file) => total + file.size, 0) > SOURCE_BYTE_LIMIT)
      throw new Error(tr('Choose up to two JSON files within the combined 5 MB limit.', '合計5 MB以内のJSONを2件まで選んでください。'));
    const decode = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const texts = await Promise.all(files.map(async file => decode.decode(await file.arrayBuffer())));
    const arms = texts.map(raw => JSON.parse(raw.replace(/^\uFEFF/, '')));
    if (arms.some(input => input?.schema !== 'deadline-lens/instrumentation/v1') &&
        !(arms.length === 1 && arms[0]?.a?.schema === 'deadline-lens/instrumentation/v1' && arms[0]?.b?.schema === 'deadline-lens/instrumentation/v1'))
      throw new Error(tr('Choose SDK capture files. Use Lab Import JSON for previous QNX data or Capsules.', 'SDK計測ファイルを選んでください。既存QNXデータやCapsuleは開発ラボのJSON読込を使用してください。'));
    if (revision !== importRevision) return;
    const raw = texts.length === 1 ? texts[0] : '{"a":' + texts[0].replace(/^\uFEFF/,'') + ',"b":' + texts[1].replace(/^\uFEFF/,'') + '}';
    openRaw(raw); show('lab'); focusSection('compareTitle');
  } catch (error) { if (revision === importRevision) $('sdkStatus').textContent = error.message; }
};
$('sdkCopy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('sdkCode').textContent);
    $('copyStatus').textContent = tr('Snippet copied.','コードをコピーしました。');
  } catch {
    const range = document.createRange(); range.selectNodeContents($('sdkCode'));
    getSelection().removeAllRanges(); getSelection().addRange(range);
    $('copyStatus').textContent = tr('Snippet selected. Press Ctrl+C to copy.','コードを選択しました。Ctrl+Cでコピーできます。');
  }
};
function showRecovery(result, liveNow) {
  const data = recoverySummary(result.events);
  if (!data.complete) throw new Error('Incomplete recovery recording.');
  const list = l('ol');
  for (const event of result.events) list.append(l('li', `${event.kind} · ${fmt(event.atUs)} ms`));
  $('recoveryResult').replaceChildren(l('p', `${liveNow ? 'LIVE QNX' : 'RECORDED QNX'} ${result.qnx} · ` +
    tr('Timeout → first valid reply', 'タイムアウト → 最初の正常応答') + ` · ${fmt(data.recoveryUs)} ms`), list);
}
$('recordedRecovery').onclick = async () => {
  try { showRecovery(JSON.parse(await recording('qnx-recovery')), false); }
  catch (error) { $('recoveryResult').textContent = error.message; }
};
$('nativeRecovery').onclick = async () => {
  $('nativeRecovery').disabled = true;
  try { showRecovery(await live.recover(), true); }
  catch (error) { $('recoveryResult').textContent = error.message; }
  finally { updateLiveControls(); }
};
function fill(config) {
  for (const key of fields) label[key].value = msFields.includes(key) ? config[key] / 1000 : config[key];
}
function updatePresetLabels() {
  const id = $('preset').value || PRESETS[0].id;
  $('preset').replaceChildren(...PRESETS.map(p => {
    const option = l('option', tr(p.en, p.ja)); option.value = p.id; return option;
  }));
  $('preset').value = id;
  const p = PRESETS.find(item => item.id === id);
  $('presetGoal').textContent = tr(p.goal, p.goalJa);
}
function run(withGuide = false) {
  try {
    const raw = Object.fromEntries(fields.map(key => {
      const input = label[key];
      return [key, input.type === 'number' ? msFields.includes(key) ? Math.round(input.valueAsNumber * 1000) : input.valueAsNumber : input.value];
    }));
    const result = simulatePair(raw);
    setPair(normalizeRun(result.a), normalizeRun(result.b), withGuide);
  } catch (error) { failure(error.message); }
}
function setPair(a, b = null, withGuide = false, raw = null, policy = null, measuredNow = false) {
  stop();
  pair = { a, b }; livePair = measuredNow; original = raw; sourcePolicy = policy; aligned = alignInputs(a,b); guided = withGuide; selected = 0; failure();
  lastGate = null;
  $('budget').textContent = '';
  $('capsuleStatus').textContent = '';
  $('guidedStatus').textContent = '';
  render();
}
function stop() {
  if (playing) clearInterval(playing);
  playing = 0;
  $('play').textContent = tr('Slow play', 'スロー再生');
}
function choose(n) {
  selected = Math.min(Math.max(0,n), Math.max(0,aligned.length-1));
  $('sample').value = selected; renderTrace();
}
function download(filename, type, content, showInBrowser = false) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = l('a');
  a.href = url;
  if (showInBrowser) { a.target = '_blank'; a.rel = 'noopener'; }
  else a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), showInBrowser ? 120000 : 1500);
}
function chart(run, ymax) {
  const chart = svg('svg', { viewBox: '0 0 600 150', class: 'plot', role: 'img',
    'aria-label': tr('Sample elapsed time and deadline overlay', '標本の全体応答と期限') });
  const rows = run.samples;
  const skip = Math.max(1, Math.ceil(rows.length / 180));
  const display = [];
  for (let i = 0; i < rows.length; i += skip) {
    const segment = rows.slice(i, i + skip).filter(s => s.elapsedUs != null);
    if (segment.length) display.push({ index: i, value: Math.max(...segment.map(s => s.elapsedUs)), missed: segment.some(s => s.missed) });
  }
  const y = x => 126 - x / Math.max(ymax, 1) * 108;
  const w = 550 / Math.max(display.length, 1);
  for (const at of [0, ymax / 2, ymax]) {
    chart.append(svg('line', { x1: 35, x2: 590, y1: y(at), y2: y(at), stroke: '#2a4560' }));
    const text = svg('text', { x: 4, y: y(at) + 4, fill: '#a4b5cc', 'font-size': '9' });
    text.textContent = fmt(at, 1); chart.append(text);
  }
  for (const row of display) chart.append(svg('rect', { x: 36 + row.index / rows.length * 550,
    y: y(row.value), width: Math.min(19, Math.max(1, w * .68)), height: Math.max(1, 126 - y(row.value)),
    fill: row.missed ? 'var(--orange)' : 'var(--cyan)', opacity: .88 }));
  if (run.settings.deadlineUs != null && run.settings.deadlineUs <= ymax)
    chart.append(svg('line', { x1: 35, x2: 590, y1: y(run.settings.deadlineUs), y2: y(run.settings.deadlineUs),
      stroke: '#edf4ff', 'stroke-dasharray': '5 5', opacity: '.9' }));
  const unit = svg('text', { x: 4, y: 143, fill: '#a4b5cc', 'font-size': '10' });
  unit.textContent = 'ms'; chart.append(unit);
  return chart;
}
function render() {
  if (!pair) return;
  refreshHeader();
  const runs = [pair.a, pair.b].filter(Boolean), totals = runs.map(summary);
  const comparison = pair.b && compareRuns(pair.a, pair.b, 'ab');
  const variant = pair.a.instrumentation?.factor;
  const changed = variant === 'cpu-load' ? tr('Matched input schedule · CPU load comparison','同一入力スケジュール・CPU負荷の比較')
    : tr('Matched inputs and workload · inheritance comparison', '同一入力と負荷で優先度継承を比較');
  const title = comparison ? comparison.comparable ? changed
    : tr('Unmatched conditions', '比較条件に不一致・欠損') : tr('Single imported run', 'インポートした単一実験');
  $('experiment').textContent = title + ' · ' + tr('duration', '実験時間') + ' ' +
    (pair.a.durationUs == null ? '—' : (pair.a.durationUs / 1e6).toFixed(2) + ' s') +
    (pair.a.startedAt ? ' · ' + pair.a.startedAt + ' → ' + (pair.a.endedAt ?? '—') : '');
  if (pair.a.instrumentation) $('experiment').textContent += ' · ' + pair.a.instrumentation.task +
    ' · SDK ' + pair.a.softwareVersion + ' · ' + tr('lost markers','欠落マーカー') + ' ' + [pair.a,pair.b].filter(Boolean).map(r=>r.instrumentation?.dropped ?? '—').join('/');
  if (comparison && !comparison.comparable) $('experiment').textContent += ' · ' + comparison.reasons.join(', ');
  const max = Math.max(...totals.map((s, i) => Math.max(s.metrics.elapsedUs.max ?? 0, runs[i].settings.deadlineUs ?? 0)), 1);
  $('cases').replaceChildren(...runs.map((r, i) => {
    const s = totals[i], card = l('article', null, 'case case-' + (i ? 'b' : 'a'));
    card.append(l('h3', typeName(r, i ? 'B' : 'A')), l('p', sourceLabel(r), 'micro'));
    const kpi = l('div', null, 'kpi');
    kpi.append(l('strong', s.misses + '/' + (s.outcomeCount || '—')), l('span', tr('deadline misses', '期限超過') +
      (s.missRate === null ? '' : ' · ' + (100 * s.missRate).toFixed(1) + '%')));
    const strip = l('div', null, 'metric-strip');
    const periodic = r.instrumentation?.profile === 'periodic';
    for (const [value, caption] of [[fmt(s.metrics[periodic ? 'workUs' : 'ipcUs'].p99) + ' ms', periodic ? tr('Work p99','処理 p99') : 'IPC p99'], [fmt(s.metrics.wakeUs.p99) + ' ms', tr('Wake p99','起床 p99')],
      [fmt(s.metrics.elapsedUs.max) + ' ms', tr('Max elapsed','全体最大')], [s.timeouts + ' / ' + s.count, tr('Timeouts','タイムアウト')]]) {
      const item = l('div'); item.append(l('b', value), l('span', caption)); strip.append(item);
    }
    card.append(kpi, strip, chart(r, max), l('p', tr('End-to-end time · dashed line shows the deadline.', '全体応答時間・破線は期限。'), 'micro'));
    const details = l('details'), scroll = l('div', null, 'table-scroll'), table = l('table');
    details.append(l('summary', tr('All metrics (ms)', 'すべての指標 (ms)')));
    const heading = table.createTHead().insertRow();
    for (const title of [tr('Metric', '指標'), 'n', 'Mean', 'p50', 'p95', 'p99', 'Max']) heading.append(l('th', title));
    for (const key of METRICS) {
      const row = table.insertRow(), m = s.metrics[key];
      row.append(l('th', metricName(key, locale)), l('td', m.n), ...['mean', 'p50', 'p95', 'p99', 'max'].map(k => l('td', fmt(m[k]))));
    }
    scroll.append(table); details.append(scroll); card.append(details);
    return card;
  }));
  $('sample').max = Math.max(0,aligned.length-1);
  $('sample').value = selected;
  renderTrace();
  renderDoctor();
  renderGuided();
  renderTriage();
  renderHeatmap();
  twins.refresh();
  $('ipcCap').closest('label').querySelector('span').textContent = (pair.b ?? pair.a).instrumentation?.profile === 'periodic'
    ? tr('Work p99 cap (ms)','処理 p99 上限 (ms)') : tr('IPC p99 cap (ms)','IPC p99 上限 (ms)');
}
function renderGuided() {
  $('guidedSummary').hidden = !guided;
  if (!guided) return;
  $('guidedSave').textContent = pair.b?.settings.inherit === true ? tr('Save inherited baseline','継承ありを基準に保存') : tr('Save condition B as baseline','条件Bを基準に保存');
  const a = summary(pair.a), b = summary(pair.b);
  const cards = [
    [pair.a.source === 'educational-simulation' || livePair ? tr('1 · Reproduce','1 · 再現') : tr('1 · Inspect recording','1 · 記録を確認'), typeName(pair.a,'A'), a],
    [tr('2 · Inspect','2 · 診断'), tr('Open the same input in Time Microscope, then inspect the Doctor’s evidence.',
      '時間の顕微鏡で同じ入力を開き、Doctorで原因候補と根拠を確認します。'), null],
    [tr('3 · Compare','3 · 比較'), typeName(pair.b,'B'), b],
  ];
  $('guidedResults').replaceChildren(...cards.map(([title,detail,s]) => {
    const card = l('article');
    card.append(l('h3',title),l('p',detail));
    if (s) card.append(l('strong',s.misses+'/'+s.outcomeCount+' '+tr('misses','期限超過')));
    return card;
  }));
}
const triageLabels={
  firstMiss:['First deadline miss','最初の期限超過'],
  maxOverrun:['Largest deadline overrun','最大の期限超過'],
  maxIPC:['Largest IPC response','最大IPC応答時間'], maxWake:['Largest wake delay','最大起床遅延'],
  improved:['Largest IPC improvement','IPCの最大改善'], worsened:['Largest IPC regression','IPCの最大悪化'],
  sharedMiss:['Both arms missed','両条件で超過'], missing:['Missing data','欠損データ']
};
function renderTriage() {
  const menu=$('triageSelector'), saved=menu.value;
  important=pickSamples(pair.a,pair.b);
  menu.replaceChildren(...Object.entries(important).map(([key,item])=>{
    const titles=triageLabels[key];
    const option=l('option',tr(...titles)+(item ? ' · ID '+item.id : ' · '+tr('No match','該当なし')));
    option.value=key; option.disabled=!item; return option;
  }));
  if (important[saved]) menu.value=saved;
  else menu.value=Object.keys(important).find(key=>important[key])??'';
  $('triageGo').disabled=!menu.value;
  $('triageStatus').textContent='';
}
function renderHeatmap() {
  const table=$('heatmapGrid'), metric=$('heatmapMetric').value;
  $('heatmapIntro').textContent = heatSource !== 'model' ? (heatSource === 'live' ? 'LIVE QNX' : 'RECORDED QNX') +
    tr(' · 24 inputs per arm, 10 ms period. The grid marks unmeasured conditions.', ' · 各条件24入力、周期10 ms。測っていないセルは未計測と表示します。') :
    tr('SIMULATION · 24 inputs per arm, 20 ms period. A is fixed priority and B uses inheritance.', strings.heatmapIntro);
  table.replaceChildren();
  const heading=table.createTHead().insertRow();
  heading.append(l('th',tr('Deadline ↓ / load →','期限 ↓ / 負荷 →')));
  for (const load of HEAT_LOAD) heading.append(l('th',fmt(load,0)+' ms'));
  const body=table.createTBody();
  function read(s) {
    if (metric==='miss') return (s.missRate==null ? '—':(100*s.missRate).toFixed(0)+'%');
    const value=metric==='ipc' ? s.metrics.ipcUs.p95 : metric==='wake' ? s.metrics.wakeUs.p95 : s.metrics.elapsedUs.max;
    return fmt(value)+' ms';
  }
  for(const deadline of HEAT_DEADLINE) {
    const row=body.insertRow(), label=l('th',fmt(deadline,0)+' ms'); label.scope='row'; row.append(label);
    for(const load of HEAT_LOAD) {
      const td=row.insertCell(), cell=heatCells.get(deadline+':'+load);
      if(!cell) {td.textContent=tr('Unmeasured','未計測');continue;}
      const button=l('button',null,'heat-cell');
      button.type='button'; button.dataset.cell='ready';
      button.dataset.outcome=cell.a.missRate || cell.b.missRate ? 'miss':'clear';
      button.append(l('span','A '+read(cell.a)),l('span','B '+read(cell.b)),l('small','n='+cell.a.count+'/'+cell.b.count));
      button.onclick=()=>{
        if (!cell.raw) { $('preset').value='inversion'; fill(cell.pair.a.settings); updatePresetLabels(); }
        setPair(normalizeRun(cell.pair.a),normalizeRun(cell.pair.b),true,cell.raw ?? null,null,Boolean(cell.live));
        focusSection('guidedTitle');
      };
      td.append(button);
    }
  }
}
function updateDetail() {
  const shown=$('labView').dataset.level!=='basic';
  $('detailToggle').setAttribute('aria-pressed',String(shown));
  $('detailToggle').textContent=shown ? tr('Technical view · switch to essentials','詳細表示 · 基本表示へ') :
    tr('Essential view · show technical tools','基本表示 · 詳細ツールへ');
}
function focusSection(id) {
  const section = $(id);
  section.tabIndex = -1; section.focus({preventScroll:true}); section.scrollIntoView({block:'start'});
}
const lanes = [['high','High client','高：クライアント'], ['middle','Mid workload','中：CPU負荷'], ['low','Low server','低：サーバー'], ['link','Transport','通信']];
function renderTrace() {
  const displayed = [[pair.a, 'A'], ...(pair.b ? [[pair.b, 'B']] : [])];
  const selection = aligned[selected];
  const rows = displayed.map(([,key]) => selection?.[key.toLowerCase()]);
  const origins = rows.map(row => row?.releaseUs ?? row?.events.reduce((min,e) => Math.min(min,e.at),Infinity));
  const range = Math.max(1000, ...rows.flatMap((row,i) => {
    if (!row || !Number.isFinite(origins[i])) return [];
    return [row.deadlineUs == null ? 0 : row.deadlineUs-origins[i],
      ...row.events.map(e => (e.end ?? e.at) - origins[i])];
  }));
  const unit = $('unit').value;
  const magnitude = unit === 's' ? 1e6 : unit === 'ms' ? 1e3 : 1;
  const disp = value => (value / magnitude).toFixed(unit === 's' ? 5 : unit === 'ms' ? 2 : 0) + ' ' + (unit === 'us' ? 'µs' : unit);
  const textFor = event => event.kind + ' · ' + disp(event.at) + (event.end == null ? '' : ' → ' + disp(event.end)) +
    ' · ' + event.basis + (event.detail === undefined ? '' : ' · p' + event.detail) + (event.code == null ? '' : ' · code ' + event.code);
  $('traces').replaceChildren(...displayed.map(([r, key], index) => {
    const box = l('section', null, 'tracebox case-' + key.toLowerCase());
    box.append(l('h3', typeName(r, key)), l('p', sourceLabel(r), 'micro'));
    const row = rows[index];
    if (!row) { box.append(l('p', tr('This input ID is absent from this run.', 'この条件に同じ入力IDの標本がありません。'))); return box; }
    box.append(l('p','ID '+inputKey(row)+' · '+(row.missed === null ? tr('Outcome unknown','期限判定なし') :
      row.missed ? tr('Deadline missed','期限超過') : tr('Met deadline','期限内'))+' · '+tr('Receive wait','受信待ち')+' '+(row.queueWaitUs == null ? '—' : disp(row.queueWaitUs)),'micro'));
    if (!Number.isFinite(origins[index])) { box.append(l('p',tr('No timestamp origin recorded.','時刻の基準がありません。'))); return box; }
    if (row.releaseUs == null) box.append(l('p',tr('Relative to first event; release unavailable.','リリース不明のため最初のイベントを起点に表示。'),'micro'));
    const scroll = l('div', null, 'trace-scroll'), track = l('div', null, 'track');
    track.style.setProperty('--zoom', zoom);
    const base = origins[index];
    const events = row.events.slice(0,240);
    if (row.deadlineUs != null && !events.some(event=>event.kind === 'deadline'))
      events.push({at:row.deadlineUs,lane:'link',kind:'deadline',basis:'inferred'});
    const list = l('label',tr('Event details','イベント詳細'),'event-list');
    const menu = l('select');
    const placeholder = l('option',tr('Select event','イベントを選択')); placeholder.value = ''; menu.append(placeholder);
    const details = e => { $('eventDetail').textContent = key + ' #' + row.id + ' · ' + textFor({ ...e, at: e.at - base, end: e.end === undefined ? undefined : e.end - base }); };
    for (const [lane, en, ja] of lanes) {
      const bar = l('div', null, 'lane'); bar.append(l('span', tr(en, ja), 'lane-label'));
      for (const e of events.filter(event => event.lane === lane)) {
        const percentage = x => Math.max(0, Math.min(99.7, (x - base) / range * 100));
        const marker = l('button', null, 'event ' + (e.end == null ? 'point ' : 'interval ') + lane + ' ' + e.kind + ' ' + e.basis);
        marker.type = 'button';
        marker.style.left = percentage(e.at) + '%';
        if (e.end != null) marker.style.width = Math.max(.6, percentage(e.end) - percentage(e.at)) + '%';
        marker.title = textFor(e); marker.setAttribute('aria-label', textFor(e));
        marker.tabIndex = -1;
        marker.addEventListener('click', () => details(e));
        bar.append(marker);
      }
      track.append(bar);
    }
    const axis = l('div', null, 'axis');
    axis.append(...Array.from({ length: 6 }, (_, i) => l('span', disp(range * i / 5))));
    track.append(axis); scroll.append(track); box.append(scroll);
    for (const [i,e] of events.entries()) {
      const option = l('option',textFor({...e,at:e.at-base,end:e.end == null ? undefined : e.end-base}));
      option.value = String(i); menu.append(option);
    }
    menu.onchange = () => { if (menu.value !== '') details(events[Number(menu.value)]); };
    if (events.length) { list.append(menu); box.append(list); }
    return box;
  }));
  const scrolls = [...$('traces').querySelectorAll('.trace-scroll')];
  for (const source of scrolls) source.addEventListener('scroll', () => {
    for (const destination of scrolls) if (destination !== source && Math.abs(destination.scrollLeft - source.scrollLeft) > 1)
      destination.scrollLeft = source.scrollLeft;
  }, { passive: true });
  $('sampleNumber').value = selection ? (selected+1)+' / '+aligned.length+' · ID '+selection.id : '0 / 0';
  $('eventDetail').textContent = tr('Select an event for its relative timestamp and data basis.', 'イベントを選ぶと相対時刻と記録区分を表示します。');
}
function renderDoctor() {
  const items = [...(pair.b ? diagnosePair(pair.a, pair.b).map(f => ['A/B', f]) : []),
    ...diagnose(pair.a).finding.map(f => ['A', f]), ...(pair.b ? diagnose(pair.b).finding.map(f => ['B', f]) : [])];
  const target = $('findings'); target.replaceChildren();
  for (const [key,run] of [['A',pair.a],['B',pair.b]]) {
    if (!run) continue;
    const {settings:cfg,samples}=run;
    const relevant=samples.flatMap(row=>row.events.filter(event=>event.kind==='priority-change'));
    const modeled=run.source==='educational-simulation';
    const noted=relevant.filter(event=>event.basis===(modeled ? 'simulated':'observed')).length;
    target.append(l('p',key+' · '+tr('Load','負荷')+' '+fmt(cfg.loadUs)+' ms · '+tr('Period','周期')+' '+fmt(cfg.periodUs)+' ms · n='+samples.length+
      ' · '+tr(modeled ? 'Modeled priority transitions':'Observed event-log priority transitions',modeled ? 'モデル上の優先度変化':'イベントログで観測した優先度変化')+' '+(noted||'—'),'micro'));
  }
  for (const [key, f] of items) {
    const section = l('article', null, 'finding'), words = doctorText(f.code, locale);
    section.append(l('div', key + ' · ' + ({ high: tr('High','高'), note: tr('Note','参考'), warning: tr('Review','要確認') }[f.severity]) +
      ' · n=' + f.count, f.severity === 'high' ? 'label-high' : 'label-note'),
      l('h3',words.title), l('p',words.interpretation));
    const observations=l('ul',null,'finding-values');
    observations.append(...doctorObservation(f,locale).map(item=>l('li',item)));
    section.append(observations,l('p',tr('Next experiment · ','次の実験 · ')+words.next));
    if (f.sampleIds.length) {
      const arm = (f.arm ?? key) === 'A' ? pair.a : pair.b ?? pair.a;
      const cited = arm.samples.find(s => s.id === f.sampleIds[0]);
      const button = l('button', tr('Inspect input ', '入力を確認 ') + (cited ? inputKey(cited) : f.sampleIds[0]), 'outline');
      button.type = 'button';
      button.addEventListener('click', () => {
        const i = cited ? aligned.findIndex(entry => entry.id === inputKey(cited)) : -1;
        if (i >= 0) { choose(i); $('microscope').scrollIntoView({ block:'start' }); }
      });
      section.append(button);
    }
    target.append(section);
  }
}
$('labTab').onclick = () => show('lab'); $('twinTab').onclick = () => show('twin'); $('exhibitTab').onclick = () => show('exhibit'); $('demoTab').onclick = () => show('demo');
$('sdkTab').onclick = $('openSdk').onclick = () => { show('sdk'); focusSection('sdkHeading'); };
$('openLearning').onclick = () => { show('twin'); focusSection('twinHeading'); };
$('presentation').onclick = () => {
  const enabled = document.body.dataset.presentation !== 'true';
  document.body.dataset.presentation = String(enabled);
  $('presentation').setAttribute('aria-pressed', String(enabled));
};
document.addEventListener('visibilitychange', () => { if (document.hidden) { stop(); demo.pause(); } });
$('language').onclick = () => {
  locale = locale === 'en' ? 'ja' : 'en';
  document.documentElement.lang = locale;
  $('language').textContent = tr('日本語', 'English');
  for (const [el, en] of initialText) el.textContent = locale === 'ja' ? strings[el.dataset.t] ?? en : en;
  updatePresetLabels(); render(); if (playing) $('play').textContent = tr('Pause', '一時停止');
  twins.translate(); exhibit.translate(); demo.translate(); updateDetail();
};
$('preset').onchange = () => { fill(preset($('preset').value)); updatePresetLabels(); };
$('presetIdle').onclick = () => { $('preset').value = 'idle'; fill(preset('idle')); updatePresetLabels(); run(); };
form.onsubmit = event => { event.preventDefault(); run(); };
$('sample').oninput = () => { stop(); choose(Number($('sample').value)); };
$('zoom').onchange = () => { zoom = Number($('zoom').value); renderTrace(); };
$('unit').onchange = renderTrace;
$('prev').onclick = () => { stop(); choose(selected - 1); };
$('next').onclick = () => { stop(); choose(selected + 1); };
$('play').onclick = () => {
  if (playing) { stop(); return; }
  if (selected >= Number($('sample').max)) choose(0);
  $('play').textContent = tr('Pause','一時停止');
  playing = setInterval(() => { if (selected >= Number($('sample').max)) stop(); else choose(selected + 1); }, 800);
};
$('firstMiss').onclick = () => {
  stop();
  const match = aligned.findIndex(({a,b}) => a?.missed || b?.missed);
  if (match >= 0) choose(match);
};
$('maxDelay').onclick = () => {
  stop();
  const ranked = aligned.map(({a,b},i) => ({ i,elapsed:Math.max(a?.elapsedUs ?? -1,b?.elapsedUs ?? -1) }))
    .filter(row => row.elapsed >= 0).sort((a,b)=>b.elapsed-a.elapsed);
  if (ranked.length) choose(ranked[0].i);
};
$('import').onclick = () => $('inputFile').click();
$('inputFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  const revision=++importRevision;
  const previous=pair;
  event.target.value='';
  try {
    if (file.size > 15000000) throw new Error('Import limit: 15 MB.');
    const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
    const input=JSON.parse(raw.replace(/^\uFEFF/,''));
    if (input?.schema===CAPSULE_SCHEMA) {
      const verified=await verifyCapsule(input);
      if (revision!==importRevision || pair!==previous) return;
      setPair(verified.pair.a,verified.pair.b,Boolean(verified.pair.b),input.originalText,verified.policy);
      $('capsuleStatus').textContent=tr('Verified SHA-256 · ','SHA-256照合済み · ')+verified.originalSha256;
    } else {
      if (file.size>SOURCE_BYTE_LIMIT) throw new Error('Run data import limit: 5 MB.');
      const data=importRuns(input);
      if (revision!==importRevision || pair!==previous) return;
      setPair(data.a,data.b,Boolean(data.b),raw);
    }
  } catch (error) {
    if (revision!==importRevision || pair!==previous) return;
    failure(error.message); $('capsuleStatus').textContent=error.message;
  }
};
$('json').onclick = () => download('deadline-lens-r3.json', 'application/json;charset=utf-8', original ?? JSON.stringify(pair.b ? pair : pair.a, null, 2));
$('csv').onclick = () => download('deadline-lens-r3.csv', 'text/csv;charset=utf-8', csv(...[pair.a, pair.b].filter(Boolean)));
$('report').onclick = () => download('deadline-lens-report.html', 'text/html;charset=utf-8', buildReport(pair.a, pair.b, locale, lastGate), true);
const candidate = () => $('candidate').value === 'b' && pair.b ? pair.b : pair.a;
function saveBaseline(value) {
  try {
    if (value.status !== 'complete') throw new TypeError(tr('Baseline requires a complete run.','完了した実験を基準に指定してください。'));
    localStorage.setItem('deadline-lens:r3:baseline', JSON.stringify(value));
    baseline = value;
    const message = tr('Baseline saved locally · ', 'ベースラインをこの端末に保存 · ') + value.id;
    $('budget').textContent = message;
    $('guidedStatus').textContent = message;
  } catch {
    const message = tr('Could not store the baseline locally. Download JSON to retain it.', '基準を端末に保存できませんでした。JSONをダウンロードしてください。');
    failure(message); $('guidedStatus').textContent = message;
  }
}
$('baseline').onclick = () => saveBaseline(candidate());
$('guidedRun').onclick = () => { if (form.reportValidity()) run(true); };
$('startJudge').onclick=()=>{
  show('demo'); demo.play(); focusSection('demoTitle');
  if (live.state?.status === 'ready' && !live.state.busy && !live.state.playing) void nativeRun(false, true);
  else if (!runningNative) void openRecorded();
};
$('openLab').onclick=()=>{ show('lab'); focusSection('guidedTitle'); };
$('playArena').onclick=()=>{ if (live.available) location.href='./arena/#relay'; else { show('exhibit'); focusSection('exTitle'); } };
$('detailToggle').onclick=()=>{
  const lab=$('labView'); lab.dataset.level=lab.dataset.level==='basic' ? 'detail':'basic'; updateDetail();
};
$('capsuleLoad').onclick=()=>$('inputFile').click();
$('capsuleSave').onclick=async()=>{
  const revision=pair;
  $('capsuleSave').disabled=true;
  try {
    const cap=await makeCapsule(original??JSON.stringify(pair.b ? pair:pair.a,null,2),sourcePolicy??formPolicy());
    if (revision!==pair) return;
    download('deadline-lens-capsule.json','application/json;charset=utf-8',JSON.stringify(cap,null,2));
    $('capsuleStatus').textContent=tr('Saved SHA-256 · ','保存したSHA-256 · ')+cap.originalSha256;
  } catch (error) { $('capsuleStatus').textContent=error.message; }
  finally { $('capsuleSave').disabled=false; }
};
$('triageGo').onclick=()=>{
  const picked=important[$('triageSelector').value];
  if (!picked) return;
  stop(); choose(aligned.findIndex(sample=>sample.id===picked.id));
  $('triageStatus').textContent='ID '+picked.id+(picked.arm ? ' · '+picked.arm:'')+(picked.value==null ? '' : ' · '+fmt(picked.value)+' ms');
};
$('heatmapRun').onclick=()=>{
  if (runningNative) return;
  try {
    heatSource='model'; heatCells=simulateHeatmap(); renderHeatmap();
    $('heatmapStatus').textContent=tr('16 simulated cells. Select a cell to inspect its A/B evidence.','16条件の模擬計算が完了しました。セルを選ぶとA/Bの根拠を確認できます。');
  } catch(error) { $('heatmapStatus').textContent=error.message; }
};
$('heatmapMetric').onchange=renderHeatmap;
$('guidedTrace').onclick = () => { $('firstMiss').click(); focusSection('microscope'); };
$('guidedDoctor').onclick = () => focusSection('doctorPanel');
$('guidedReport').onclick = () => $('report').click();
$('guidedSave').onclick = () => saveBaseline(pair.b);
$('guidedDownload').onclick = () => download('deadline-lens-baseline.json','application/json',JSON.stringify(pair.b,null,2));
$('guidedGate').onclick = () => { $('candidate').value = 'b'; $('check').click(); focusSection('budget'); };
function formPolicy() {
  const tailFloor = candidate().source === 'educational-simulation' ? 24 : 100;
  const primaryMetric = candidate().instrumentation?.profile === 'periodic' ? 'workP99Us' : 'ipcP99Us';
  return {schema:POLICY_SCHEMA,minimumSamples:1,rules:{
    [primaryMetric]:{max:$('ipcCap').valueAsNumber*1000,minimumSamples:tailFloor},
    wakeP99Us:{max:$('wakeCap').valueAsNumber*1000,minimumSamples:tailFloor},
    elapsedMaxUs:{max:$('maxCap').valueAsNumber*1000},missRate:{max:$('missCap').valueAsNumber/100},
  }};
}
$('exportPolicy').onclick=()=>{
  try {
    const config=formPolicy(), run=candidate();
    qualityGate(run,run,config);
    download('deadline-lens-quality-policy.json','application/json;charset=utf-8',JSON.stringify(config,null,2));
  } catch(error) { failure(error.message); }
};
$('check').onclick = () => {
  try {
    const run=candidate(), gate=qualityGate(baseline??run,run,formPolicy());
    lastGate = gate;
    const label=baseline ? tr('Quality gate','性能品質ゲート') : tr('Hard caps only · no baseline saved','上限のみ · 基準データ未保存');
    const value=(v,unit)=>v==null?'—':unit==='fraction'?(100*v).toFixed(2)+'%':fmt(v)+' ms';
    $('budget').replaceChildren(l('p',label+' · '+gate.decision));
    for (const reason of gate.conditions.reasons) $('budget').append(l('p',reason,'micro'));
    for (const item of gate.checks) $('budget').append(l('p',
      item.name+' · '+(baseline ? value(item.baseline,item.unit)+' → ' : '')+value(item.candidate,item.unit)+' / '+value(item.max,item.unit)+
      ' · '+item.status+' · n='+item.candidateSamples+(item.p99IsObservedMax ? ' · '+tr('p99 = observed max','p99 = 観測最大値') : ''),'micro'));
    failure();
  } catch(error) { failure(error.message); }
};
try {
  const stored = localStorage.getItem('deadline-lens:r3:baseline');
  if (stored) baseline = normalizeRun(JSON.parse(stored));
} catch { /* A damaged or unavailable browser store does not prevent simulations. */ }
for (const [key, range] of Object.entries(LIMITS)) {
  const scale = msFields.includes(key) ? 1000 : 1;
  label[key].min = range[0] / scale; label[key].max = range[1] / scale;
}
const twins = mountTwins($('twinView'), tr, () => pair, preset);
const exhibit = mountExhibit($('exhibitView'), tr, () => show('lab'), () => show('demo'));
const demo = mountDemo($('demoView'), tr, () => pair, () => { show('lab'); $('microscope').scrollIntoView({block:'start'}); }, () => livePair,
  () => $('openSdk').click());
fill(preset('inversion')); updatePresetLabels(); updateDetail(); run();

const initialView = new URLSearchParams(location.search).get('view');
if (initialView === 'demo') void live.detected.then(() => $('startJudge').click());
if (initialView === 'sdk') show('sdk');
if (initialView === 'replay') void live.detected.then(async () => {
  show('lab'); focusSection('guidedTitle');
  try {
    if (live.state?.status !== 'ready') throw new Error(tr('Start the QNX live service before replaying a race.', 'QNXライブサービスを起動してからレースを再生してください。'));
    const recording = JSON.parse(sessionStorage.getItem('deadline-lens:pending-replay'));
    if (!recording?.events?.length) throw new Error(tr('No local race recording for this tab.','このタブにレース記録がありません。'));
    runningNative = true; stopNative = false; updateLiveControls();
    $('nativeStatus').textContent = tr('Replaying the recorded race twice…', '同じレース入力を2条件で再生中…');
    const raw = await live.compare({ periodUs: 10000, deadlineUs: 10000, loadUs: 12000, count: Math.min(240, recording.events.length) }, recording);
    if (raw) { openRaw(raw, true); focusSection('compareTitle'); }
    $('nativeStatus').textContent = raw ? tr('Race replay complete.', 'レース比較が完了しました。') : tr('Replay cancelled.','再生を中止しました。');
  } catch (error) { failure(error.message); }
  finally { runningNative = false; updateLiveControls(); }
});
if (initialView === 'arena') {
  if (['http:', 'https:'].includes(location.protocol)) {
    fetch('./api/status').then(response => response.ok ? response.json() : null).then(state => {
      if (state?.type === 'status') location.replace('./arena/#relay');
      else show('exhibit');
    }).catch(() => show('exhibit'));
  } else show('exhibit');
}
