import { mountArena } from './arena.mjs';
import { experienceWord, mountExperience } from './experience.mjs';
import { matchConfig } from './game-rules.mjs';
import { csv, statistics, validateRecording } from './measurements.mjs';

const $ = id => document.getElementById(id);
const offline = document.body.dataset.edition === 'public';
const words = {
  en: {
    lab: 'Lab', relay: 'Baton Relay', guide: 'Tutorial', labTitle: 'Real-Time Sports Lab',
    labIntro: 'Replay the same inputs on QNX and see what priority inheritance changes.',
    target: 'Target', compiler: 'Toolchain', transport: 'Transport', conditions: 'Experiment conditions',
    paired: 'Both runs use the same input, CPU load and FIFO priorities.',
    reconnect: 'Reconnect QNX', period: 'Period', load: 'Medium CPU burst', priority: 'High priority',
    sampleCount: 'Fixed samples', source: 'Input source', fixedInput: 'Fixed benchmark',
    demoInput: 'Fixed relay replay', recordedInput: 'Recorded relay', save: 'Save conditions',
    saved: 'Conditions saved on this browser.', run: 'Run A/B comparison', comparison: 'QNX comparison',
    metric: 'Metric', ipc: 'IPC response', wake: 'Wake latency', work: 'Processing time', jitter: 'Jitter',
    csv: 'Export CSV', fixed: 'Fixed priority', inherit: 'Priority inheritance', misses: 'Deadline misses',
    timeline: 'Scheduler timeline', timelineHint: 'Guest monotonic timestamps relative to the scheduled release. Slow playback changes display time only.',
    homeLabel: 'Deadline Lens home', workspaceLabel: 'Workspace',
    fixedChartLabel: 'Fixed priority measurements', inheritChartLabel: 'Priority inheritance measurements',
    previousSample: 'Previous sample', nextSample: 'Next sample', replaySample: 'Replay sample',
    fixedLanesLabel: 'Fixed priority thread timeline', inheritLanesLabel: 'Inherited priority thread timeline',
    courseProgress: 'Course progress',
    slow: 'Slow play', pause: 'Pause', starting: 'Starting QNX', ready: 'QNX connected', disconnected: 'QNX offline',
    noData: 'Run an experiment to see measurements.', measuring: 'Measuring on the QNX guest…',
    complete: 'Measured on QNX · identical input verified', pending: 'Waiting for QNX samples',
    average: 'Mean', max: 'Max', high: 'High', medium: 'Mid', low: 'Low', due: 'Deadline',
    inputTime: 'Input offset', received: 'Guest received', started: 'Low starts', finished: 'Completed',
    legend: 'Faint bars = waiting or blocked · Solid bars = running · Dashed orange = deadline',
    effective: 'Effective priority', scored: 'Points', yes: 'miss', no: 'within deadline',
    better: 'Inheritance reduced deadline misses in this run. Compare the receiver’s effective priority and the order of the middle burst.',
    otherwise: 'Inheritance did not reduce the miss count in this run. Compare the timeline, wake latency and effective priority before drawing conclusions.',
    relayTitle: '10 ms Baton Relay', relayIntro: 'Two players. One baton. Press when your handoff enters the window.',
    player1: 'Player 1', player2: 'Player 2', raceStart: 'Start relay', raceStop: 'End relay',
    raceReplay: 'Replay My Race', raceHelp: 'P1 A · P2 L · ±400 ms window. A valid handoff earns 100 points, or 50 if QNX misses the 10 ms deadline.',
    technicalTitle:'Technical result',technicalHint:'Player timing is relative to the course cue. QNX measures guest delays separately.',technicalInputs:'Inputs',
    technicalOffset:'Mean absolute player offset (ms)',technicalIpc:'IPC p95 (ms)',technicalWake:'Wake p95 (ms)',technicalMax:'Maximum elapsed (ms)',
    recent: 'Recent handoffs', recentHint: 'Input offset uses the host clock. The QNX event and internal durations use the guest clock.',
    raceReady: 'Ready', raceDone: 'FINISH!', hitNow: 'Press now', nextHandoff: 'Next handoff',
    arenaLength: 'Round length', arenaExhibit: 'Exhibition · return to ready after 12 s', workbenchLink: 'Return to the Developer Workbench',
    hostRoundTrip: 'Host request RTT', guestIpc: 'Guest IPC', pass: 'Baton passed',
    window: 'Outside handoff window', turn: 'Other player’s turn', duplicate: 'Handoff already scored',
    deadline: 'Guest deadline missed', noHits: 'Your handoffs will appear here.',
    guideTitle: 'Why a deadline can slip',
    guide1: 'The high-priority client needs a reply from the low-priority server.',
    guide2: 'With fixed priority the medium-priority workload gets CPU time while the client waits.',
    guide3: 'With inheritance QNX raises the receiver to the sender’s priority, allowing it to complete the work first.',
    guide4: 'A deadline is a time by which work must finish. Jitter is variation in timing. The graph shows real guest timestamps from the current run.',
    back: 'Open the experiment',
  },
  ja: {
    lab: '計測ラボ', relay: 'バトンリレー', guide: 'チュートリアル', labTitle: 'リアルタイム運動会研究所',
    labIntro: '同じ入力を QNX で再生し、優先度継承で処理の順序がどう変わるか確かめます。',
    target: 'ターゲット', compiler: 'ツールチェーン', transport: '通信', conditions: '実験条件',
    paired: '入力、CPU 負荷、FIFO の優先度をそろえて比較します。',
    reconnect: 'QNX に再接続', period: '周期', load: '中優先度の CPU 負荷', priority: '高優先度',
    sampleCount: '固定入力の標本数', source: '入力', fixedInput: '固定ベンチマーク',
    demoInput: '固定リレー再生', recordedInput: '記録したリレー', save: '条件を保存',
    saved: 'このブラウザーに条件を保存しました。', run: 'A/B 比較を実行', comparison: 'QNX 実測の比較',
    metric: '指標', ipc: 'IPC 応答時間', wake: '起床遅延', work: '処理時間', jitter: 'ジッター',
    csv: 'CSV を出力', fixed: '固定優先度', inherit: '優先度継承あり', misses: '期限超過',
    timeline: 'スケジューリングの時系列', timelineHint: '予定時刻を 0 とした QNX の時刻です。スロー再生では表示速度だけを変えます。',
    homeLabel: 'Deadline Lens ホーム', workspaceLabel: 'メインナビゲーション',
    fixedChartLabel: '固定優先度の計測グラフ', inheritChartLabel: '優先度継承ありの計測グラフ',
    previousSample: '前のサンプル', nextSample: '次のサンプル', replaySample: '再生位置',
    fixedLanesLabel: '固定優先度のスレッド時系列', inheritLanesLabel: '優先度継承ありのスレッド時系列',
    courseProgress: 'コースの進み具合',
    slow: 'スロー再生', pause: '一時停止', starting: 'QNX を起動中', ready: 'QNX に接続済み', disconnected: 'QNX 未接続',
    noData: '比較を実行すると実測値が表示されます。', measuring: 'QNX ゲストで計測中…',
    complete: 'QNX で計測済み・同一入力を確認', pending: 'QNX の実測値を待機中',
    average: '平均', max: '最大', high: '高', medium: '中', low: '低', due: '期限',
    inputTime: '入力オフセット', received: 'ゲスト受信', started: '低優先度開始', finished: '処理完了',
    legend: '薄い帯は待機・ブロック、濃い帯は実行、オレンジの破線は期限',
    effective: '実効優先度', scored: '加点', yes: '超過', no: '期限内',
    better: 'この計測では継承ありの期限超過が減りました。受信側の実効優先度と、中優先度の処理が始まる順序を確認できます。',
    otherwise: 'この計測では継承ありの期限超過数は減りませんでした。起床遅延と実効優先度をタイムラインで確認できます。',
    relayTitle: '10 ms バトンリレー', relayIntro: '2人で1本のバトンをつなぎます。自分の合図に合わせてキーを押してください。',
    player1: 'プレイヤー1', player2: 'プレイヤー2', raceStart: 'リレー開始', raceStop: '終了',
    raceReplay: '自分のレースを技術分析する', raceHelp: 'P1 は A、P2 は L。合図の前後400 msで100点。QNX が10 msの期限を超過すると50点です。',
    technicalTitle:'技術リザルト',technicalHint:'プレイヤーの精度は合図との時差です。QNXゲストの処理遅延は別に計測しています。',technicalInputs:'入力数',
    technicalOffset:'合図との平均絶対差 (ms)',technicalIpc:'IPC p95 (ms)',technicalWake:'起床遅延 p95 (ms)',technicalMax:'最大応答 (ms)',
    recent: '受け渡し履歴', recentHint: '入力はホストの経過時刻。ゲスト内の処理時刻と所要時間は QNX の時計で計測します。',
    raceReady: '準備完了', raceDone: 'FINISH!', hitNow: 'いま押す', nextHandoff: '次の受け渡し',
    arenaLength: 'ラウンド時間', arenaExhibit: '展示モード · 12秒後に準備画面へ', workbenchLink: '開発ワークベンチへ戻る',
    hostRoundTrip: 'ホストからの往復', guestIpc: 'ゲストIPC', pass: 'バトンを受け渡した',
    window: '判定時間外', turn: '相手の番', duplicate: '採点済み', deadline: 'ゲストの期限超過', noHits: '受け渡しがここに表示されます。',
    guideTitle: '処理がなぜ期限に遅れるのか',
    guide1: '高優先度の処理が、低優先度サーバーの応答を待ちます。',
    guide2: '固定優先度では、中優先度の負荷処理が先に CPU を使い、応答を待たせます。',
    guide3: '継承ありでは QNX が受信側の優先度を送信側まで引き上げ、処理を先に完了できるようにします。',
    guide4: 'デッドラインは処理を終える期限です。ジッターは時刻のばらつきです。グラフには QNX ゲストの実測時刻が表示されます。',
    back: '比較実験を開く',
  },
};

function storage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

let language = storage('lens.language', 'en') === 'ja' ? 'ja' : 'en';
const t = key => experienceWord(key, language) ?? words[language][key] ?? key ?? '';
const cases = ['fixed', 'inherit'];
const colors = { fixed: '#ffb177', inherit: '#62eadc', mid: '#a3bcff' };
let state = { status: offline ? 'offlineSource' : 'starting', busy: false };
let result;
let resultOrigin = 'liveQnx';
let active;
let selected = 0;
let playback;
let recorded = storage('lens.recorded', []);
if (!Array.isArray(recorded)) recorded = [];
let recordedMatch = storage('lens.recordedMatch', null);
let paintScheduled = false;
let visible = 'home';
let judgeWaiter;
let arena;
let experience;

function showNotice(message = '') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}

function settings() {
  return {
    periodUs: Math.round(Number($('periodUs').value) * 1000),
    loadUs: Math.round(Number($('loadUs').value) * 1000),
    high: Number($('high').value),
    count: Number($('count').value),
  };
}

const previous = storage('lens.settings', null);
if (previous) {
  for (const key of ['periodUs', 'loadUs', 'high', 'count']) {
    if (Number.isInteger(previous[key])) $(key).value = previous[key] / (key.endsWith('Us') ? 1000 : 1);
  }
}

function translate() {
  document.documentElement.lang = language;
  $('language').textContent = language === 'en' ? '日本語' : 'English';
  $('language').lang = language === 'en' ? 'ja' : 'en';
  document.querySelectorAll('[data-t]').forEach(element => { element.textContent = t(element.dataset.t); });
  document.querySelectorAll('[data-t-label]').forEach(element => {
    element.setAttribute('aria-label', t(element.dataset.tLabel));
  });
  updateStatus();
  queuePaint();
  arena?.render();
  experience?.render();
}

function updateStatus() {
  $('connection').dataset.state = state.status;
  $('connection').lastElementChild.textContent = t(state.status);
  $('reconnect').hidden = offline || state.status !== 'disconnected';
  $('run').disabled = state.status !== 'ready' || state.busy || state.playing;
  $('cancel').hidden = offline || !active;
  $('run').hidden = offline;
  $('controls').querySelector('.fields').hidden = offline;
  $('save').hidden = offline;
  $('priorities').hidden = offline;
  $('connection').lastElementChild.textContent = t(offline && result ? 'recordedQnx' : state.status);
  $('os').textContent = state.guest ? `${state.guest.system} ${state.guest.release} · ${state.guest.machine}` : 'QNX —';
  $('os').title = state.guest?.version ?? '';
  const gccVersion = state.guest?.compiler?.match(/\d+\.\d+\.\d+$/)?.[0];
  $('compiler').textContent = gccVersion ? `${state.guest.target} · GCC ${gccVersion}` : 'x86_64 —';
  $('compiler').title = state.guest?.compiler ?? '';
  $('source').options[2].disabled = recorded.length === 0;
  const { high } = settings();
  $('priorities').textContent = `LOW ${high - 2} / MID ${high - 1} / HIGH ${high}`;
  $('csv').disabled = $('json').disabled = !result || Boolean(active);
  $('run-status').textContent = active ? t('measuring') : result
    ? t(resultOrigin) + (resultOrigin === 'liveQnx' && state.status === 'ready' ? ' · ' + t('complete') : '')
    : t('noData');
  if (offline && result) {
    $('os').textContent = `${result.guest.system} ${result.guest.release ?? ''} · ${result.guest.machine ?? ''}`;
    $('compiler').textContent = result.guest.target ?? 'x86_64';
  }
  arena?.update(state);
  if (state.error) showNotice(state.error);
}

async function post(route, data = {}) {
  const response = await fetch('./' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || response.statusText);
  return value;
}

function useView(id) {
  if (!['home', 'lab', 'relay', 'guide', 'demo'].includes(id)) return;
  if (visible !== id && visible === 'relay') arena?.hide();
  if (visible !== id && visible === 'demo') experience?.hide();
  if (id !== 'lab') stopPlayback();
  visible = id;
  if (location.hash !== '#' + id && (location.hash || id !== 'home')) window.history.replaceState(null, '', '#' + id);
  document.querySelectorAll('.view').forEach(element => { element.hidden = element.id !== id; });
  document.querySelectorAll('.tab').forEach(button => {
    button.classList.toggle('active', button.dataset.view === id);
    button.setAttribute('aria-pressed', String(button.dataset.view === id));
  });
  window.scrollTo(0, 0);
  if (id === 'lab') queuePaint();
  if (id === 'relay') arena?.render();
  if (id === 'demo') experience?.show();
}

document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', event => {
  event.preventDefault();
  useView(button.dataset.view);
}));
$('language').addEventListener('click', () => {
  language = language === 'en' ? 'ja' : 'en';
  store('lens.language', language);
  translate();
});
$('controls').addEventListener('input', updateStatus);
$('save').addEventListener('click', () => {
  if (!$('controls').reportValidity()) return;
  showNotice(store('lens.settings', settings()) ? t('saved') : t('notRecorded'));
});
$('reconnect').addEventListener('click', () => post('api/reconnect').catch(error => showNotice(error.message)));
$('cancel').addEventListener('click', () => post('api/compare/cancel').catch(error => showNotice(error.message)));
$('controls').addEventListener('submit', async event => {
  event.preventDefault();
  showNotice();
  stopPlayback();
  const source = $('source').value;
  const events = source === 'recorded' ? recorded : source === 'demo'
    ? [{ player: 1, timeUs: 3_000_000 }, { player: 2, timeUs: 6_000_000 }, { player: 1, timeUs: 9_000_000 }]
    : undefined;
  try {
    if (!offline) await post('api/compare', { settings: settings(), events, match: source === 'recorded' && recordedMatch || undefined });
  } catch (error) {
    showNotice(error.message);
  }
});

function settleJudge(error, value) {
  if (!judgeWaiter) return;
  const waiter = judgeWaiter;
  judgeWaiter = undefined;
  clearTimeout(waiter.timer);
  waiter.signal?.removeEventListener('abort', waiter.cancellation);
  if (error) waiter.reject(error);
  else waiter.resolve(value);
}

function acceptLive(message) {
  switch (message.type) {
    case 'status':
      state = message;
      if (state.status !== 'ready' && resultOrigin === 'liveQnx') resultOrigin = 'recordedQnx';
      if (!state.busy && state.error) {
        active = undefined;
        settleJudge(new Error(state.error));
      }
      updateStatus();
      break;
    case 'progress':
      active = message.progress;
      selected = 0;
      updateStatus();
      break;
    case 'sample':
      if (active?.runs[message.mode]?.length === message.index) active.runs[message.mode].push(message);
      break;
    case 'result':
      active = undefined;
      result = message.result;
      resultOrigin = state.status === 'ready' ? 'liveQnx' : 'recordedQnx';
      settleJudge(null, result);
      updateStatus();
      break;
    case 'cancelled':
      active = undefined;
      settleJudge(new Error(t('cancelled')));
      showNotice(t('cancelled'));
      updateStatus();
      break;
    case 'warning':
      showNotice(message.message);
      break;
  }
  queuePaint();
}

if (!offline) {
  const stream = new EventSource('./api/events');
  stream.onmessage = event => acceptLive(JSON.parse(event.data));
  stream.onerror = () => {
    state = { status: 'disconnected', busy: false };
    if (!active) settleJudge(new Error(t('offlineSource')));
    active = undefined;
    if (resultOrigin === 'liveQnx') resultOrigin = 'recordedQnx';
    updateStatus();
    queuePaint();
  };
}
const ms = value => value == null ? '—' : (value / 1000).toFixed(3);

function canvas(id) {
  const element = $(id);
  const width = element.clientWidth;
  const height = element.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(2, devicePixelRatio);
  element.width = width * ratio;
  element.height = height * ratio;
  const ctx = element.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.font = '11px Consolas, monospace';
  ctx.textBaseline = 'middle';
  return { ctx, width, height };
}

function empty(ctx, width, height) {
  ctx.textAlign = 'center';
  ctx.fillStyle = '#a6b7cd';
  ctx.fillText(t('pending'), width / 2, height / 2);
}

function drawChart(mode, rows, key, ceiling) {
  if (key === 'jitterUs') rows = rows.slice(1);
  const box = canvas(mode + '-chart');
  if (!box) return;
  const { ctx, width, height } = box;
  const left = 43, right = width - 14, top = 15, bottom = height - 23;
  if ($('chart-type').value === 'histogram') {
    const bins = Array(10).fill(0);
    for (const row of rows) bins[Math.min(9, Math.floor(row[key] / ceiling * 10))]++;
    if (!rows.length) return empty(ctx, width, height);
    const max = Math.max(1, ...bins);
    const step = (right - left) / bins.length;
    ctx.fillStyle = colors[mode];
    bins.forEach((count, index) => {
      const bar = count / max * (bottom - top - 10);
      if (!count) return;
      const start = left + index * step;
      ctx.fillRect(start + 2, bottom - bar, step - 4, bar);
      ctx.fillText(String(count), start + 3, bottom - bar - 7);
    });
    ctx.fillStyle = '#a6b7cd';
    ctx.fillText('0', left, height - 8);
    ctx.textAlign = 'right';
    ctx.fillText(ms(ceiling) + ' ms', right, height - 8);
    return;
  }
  const y = value => bottom - (bottom - top) * value / ceiling;
  const x = i => left + (right - left) * i / Math.max(rows.length - 1, 1);
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const value = ceiling * i / 4;
    const py = y(value);
    ctx.strokeStyle = '#25364b';
    ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
    ctx.fillStyle = '#a6b7cd';
    ctx.fillText((value / 1000).toFixed(1), left - 5, py);
  }
  ctx.textAlign = 'left';
  ctx.fillText('ms', 8, height - 8);
  if (!rows.length) return empty(ctx, width, height);
  ctx.strokeStyle = colors[mode];
  ctx.lineWidth = 2;
  ctx.beginPath();
  rows.forEach((row, i) => i ? ctx.lineTo(x(i), y(row[key])) : ctx.moveTo(x(i), y(row[key])));
  ctx.stroke();
  rows.forEach((row, i) => {
    if (!row.miss && rows.length > 1) return;
    ctx.fillStyle = row.miss ? '#ff8068' : colors[mode];
    ctx.beginPath(); ctx.arc(x(i), y(row[key]), 3, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#a6b7cd'; ctx.fillText(String(rows[0].index + 1), left, height - 8);
  ctx.textAlign = 'right'; ctx.fillText(String(rows.at(-1).index + 1), right, height - 8);
}

function drawTimeline(mode, row, range) {
  const box = canvas(mode + '-lanes');
  if (!box) return;
  const { ctx, width, height } = box;
  if (!row) return empty(ctx, width, height);
  const left = 38, right = width - 14;
  const x = value => left + (right - left) * (value - row.releaseUs - range.min) / (range.max - range.min);
  const lanes = [
    ['high', row.sendUs, row.doneUs, colors[mode]],
    ['medium', row.middleStartUs, row.middleEndUs, colors.mid],
    ['low', row.lowStartUs, row.lowEndUs, colors[mode]],
  ];
  lanes.forEach(([label, first, last, color], i) => {
    const y = 24 + i * 29;
    ctx.fillStyle = '#a6b7cd'; ctx.fillText(t(label), 7, y);
    ctx.fillStyle = '#1a2a3e'; ctx.fillRect(left, y - 6, right - left, 12);
    if (first == null) return;
    ctx.fillStyle = color;
    if (i === 0) {
      ctx.globalAlpha = .35; ctx.fillRect(x(first), y - 6, Math.max(2, x(last) - x(first)), 12);
      ctx.globalAlpha = 1;
      for (const point of [row.wakeUs, first, last]) ctx.fillRect(x(point), y - 8, 2, 16);
    } else {
      const ready = i === 1 ? row.middleReadyUs : row.sendUs;
      if (ready != null) {
        ctx.globalAlpha = .25; ctx.fillRect(x(ready), y - 6, Math.max(0, x(first) - x(ready)), 12);
        ctx.globalAlpha = 1;
      }
      ctx.fillRect(x(first), y - 6, Math.max(2, x(last) - x(first)), 12);
    }
  });
  for (const [timestamp, color] of [[row.releaseUs, '#667c95'], [row.deadlineUs, '#ff8068']]) {
    ctx.strokeStyle = color; ctx.setLineDash([3, 3]); ctx.beginPath();
    ctx.moveTo(x(timestamp), 9); ctx.lineTo(x(timestamp), height - 20); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = '#a6b7cd'; ctx.fillText(`${(range.min / 1000).toFixed(1)} ms`, left, height - 9);
  ctx.textAlign = 'right'; ctx.fillText(`${(range.max / 1000).toFixed(1)} ms`, right, height - 9);
}

function current() { return active ?? result; }
function stopPlayback() { clearInterval(playback); playback = undefined; }

function queuePaint() {
  if (paintScheduled) return;
  paintScheduled = true;
  requestAnimationFrame(() => { paintScheduled = false; paint(); });
}

function paint() {
  const data = current();
  const key = $('metric').value;
  const allRows = cases.flatMap(mode => data?.runs[mode] ?? []);
  const ceiling = Math.max(1000, Math.ceil(Math.max(0, ...allRows.map(row => row[key])) / 1000) * 1000);
  const count = Math.max(0, ...cases.map(mode => data?.runs[mode].length ?? 0));
  selected = Math.max(0, Math.min(selected, count - 1));
  const selectedRows = cases.map(mode => data?.runs[mode][selected]);
  const range = { min: Math.min(0, ...selectedRows.filter(Boolean).map(row => row.wakeUs - row.releaseUs)),
    max: Math.max(1000, ...selectedRows.filter(Boolean).flatMap(row => [row.doneUs, row.deadlineUs, row.middleEndUs ?? 0].map(time => time - row.releaseUs))) * 1.12 };
  $('scrub').max = Math.max(0, count - 1);
  $('scrub').value = selected;
  for (const id of ['play', 'prev', 'next', 'scrub']) $(id).disabled = count === 0;
  $('next-miss').disabled = !allRows.some(row => row.miss);
  $('prev').disabled ||= selected === 0;
  $('next').disabled ||= selected + 1 >= count;
  $('play').textContent = t(playback ? 'pause' : 'slow');
  $('sample-index').textContent = count ? `${selected + 1} / ${count}` : '—';
  for (const [index, mode] of cases.entries()) {
    const rows = data?.runs[mode] ?? [];
    const stats = statistics(rows, key);
    $(mode + '-count').textContent = rows.length + ' n';
    $(mode + '-p99').textContent = stats ? ms(stats.p99) + ' ms' : '—';
    const misses = rows.filter(row => row.miss).length;
    $(mode + '-miss').textContent = rows.length ? `${misses} / ${rows.length} · ${Math.round(100 * misses / rows.length)}%` : '—';
    $(mode + '-stats').innerHTML = [t('average'), 'p50', 'p95', 'p99', t('max')].map((label, i) =>
      `<span>${label}<b>${stats ? ms(stats[['mean', 'p50', 'p95', 'p99', 'max'][i]]) : '—'}</b></span>`).join('');
    drawChart(mode, rows, key, ceiling);
    const row = selectedRows[index];
    drawTimeline(mode, row, range);
    $(mode + '-detail').textContent = row
      ? `${t('inputTime')} ${ms(row.inputUs)} ms · ${t('wokeAt')} ${ms(row.wakeUs - row.releaseUs)} ms\n` +
        `${t('started')} ${ms(row.lowStartUs - row.releaseUs)} ms · ${t('finished')} ${ms(row.doneUs - row.releaseUs)} ms\n` +
        `${t('due')} ${ms(row.deadlineUs - row.releaseUs)} ms · ${t(row.miss ? 'yes' : 'no')} · ${t('effective')} ${row.priority} · ${t('scored')} +${row.points}`
      : '—';
  }
  let interpretation = '';
  if (result && !active) {
    const [a, b] = cases.map(mode => result.runs[mode]);
    const improved = b.filter(row => row.miss).length < a.filter(row => row.miss).length;
    interpretation = t(improved ? 'better' : 'otherwise');
    if (!improved && statistics(b, 'ipcUs').p99 < statistics(a, 'ipcUs').p99)
      interpretation += ' ' + t('fasterIpc');
  }
  $('interpretation').textContent = interpretation;
  const meta = $('experiment-meta');
  meta.hidden = !data;
  if (data) {
    const { periodUs, loadUs, high } = data.settings;
    const span = cases.map(mode => {
      const rows = data.runs[mode];
      return rows.length ? ((rows.at(-1).doneUs - rows[0].releaseUs) / 1e6).toFixed(3) + ' s' : '—';
    }).join(' / ');
    meta.textContent = [
      `${data.experiment?.scheduling ?? 'FIFO'} ${high - 2}/${high - 1}/${high} · ${t('period')} ${periodUs / 1000} ms · ${t('load')} ${loadUs / 1000} ms`,
      `${t('measuredSpan')} ${span}`,
      `${t('experimentId')} ${data.experiment?.experimentId ?? '—'} · ${t('utc')} ${data.experiment?.startedAt ?? '—'}`,
    ].join('\n');
  }
}

$('metric').addEventListener('change', queuePaint);
$('chart-type').addEventListener('change', queuePaint);
$('scrub').addEventListener('input', () => { stopPlayback(); selected = Number($('scrub').value); queuePaint(); });
$('prev').addEventListener('click', () => { stopPlayback(); selected--; queuePaint(); });
$('next').addEventListener('click', () => { stopPlayback(); selected++; queuePaint(); });
$('next-miss').addEventListener('click', () => {
  stopPlayback();
  const positions = [...new Set(cases.flatMap(mode => current().runs[mode].filter(row => row.miss).map(row => row.index)))].sort((a, b) => a - b);
  selected = positions.find(index => index > selected) ?? positions[0] ?? selected;
  queuePaint();
});
$('play').addEventListener('click', () => {
  if (playback) stopPlayback();
  else {
    if (selected >= Number($('scrub').max)) selected = 0;
    playback = setInterval(() => {
      if (selected < Number($('scrub').max)) selected++;
      else stopPlayback();
      queuePaint();
    }, 650);
  }
  queuePaint();
});
window.addEventListener('resize', queuePaint);

function showResult(value, origin) {
  result = validateRecording(value);
  resultOrigin = origin;
  selected = 0;
  useView('lab');
  updateStatus();
  queuePaint();
}

async function loadExample() {
  try {
    const response = await fetch('./data/benchmark.json');
    if (!response.ok) throw new Error(t('notRecorded'));
    showResult(await response.json(), 'recordedQnx');
  } catch (error) { showNotice(error.message); }
}

function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

$('csv').addEventListener('click', () => download('deadline-lens-qnx.csv', 'text/csv', csv(result)));
$('json').addEventListener('click', () => download('deadline-lens-qnx.json', 'application/json', JSON.stringify(result, null, 2)));
$('saved-example').addEventListener('click', () => void loadExample());
$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 4_000_000) throw new Error(t('notRecorded'));
    showResult(JSON.parse(await file.text()), 'imported');
  } catch (error) { showNotice(error.message); }
  event.target.value = '';
});

const motion = $('reduce-motion');
motion.checked = Boolean(storage('lens.reducedMotion', false));
function updateMotion() { document.documentElement.dataset.motion = motion.checked ? 'reduced' : 'normal'; }
motion.addEventListener('change', () => { store('lens.reducedMotion', motion.checked); updateMotion(); });
updateMotion();
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').addEventListener('click', () => {
  const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  void action.catch(() => {});
});

arena = mountArena({
  $, t, post, offline, store, read: storage,
  onRecording(events, match, run = true) {
    if (offline) { void loadExample(); return; }
    if (!events?.length) return;
    recorded = events;
    recordedMatch = match ?? null;
    store('lens.recorded', recorded);
    store('lens.recordedMatch', recordedMatch);
    updateStatus();
    if (run) {
      if (location.pathname.startsWith('/arena/')) {
        try {
          sessionStorage.setItem('deadline-lens:pending-replay', JSON.stringify({ events, match }));
          location.assign('../?view=replay');
          return;
        } catch { /* The native lab can replay without browser storage. */ }
      }
      useView('lab');
      $('source').value = 'recorded';
      $('controls').requestSubmit();
    }
  },
});

experience = mountExperience({
  $, t, getLanguage: () => language, offline,
  loadBenchmark: loadExample,
  loadSaved(value, live) {
    if (value) showResult(value, live && state.status === 'ready' ? 'liveQnx' : 'recordedQnx');
    else void loadExample();
  },
  isConnected: () => state.status === 'ready',
  async runLive(signal) {
    if (state.status !== 'ready' || state.busy || state.playing || judgeWaiter) return;
    const match = matchConfig({ mode: 'relay', difficulty: 'standard' });
    const events = [
      { player: 1, timeUs: 3_000_000, inputId: 'showcase-1', source: 'demo' },
      { player: 2, timeUs: 6_000_000, inputId: 'showcase-2', source: 'demo' },
    ];
    const answer = new Promise((resolve, reject) => {
      const timer = setTimeout(() => settleJudge(new Error(t('notRecorded'))), 28000);
      judgeWaiter = { resolve, reject, timer, signal };
    });
    const waiter = judgeWaiter;
    void post('api/compare', { settings: { periodUs: 10000, loadUs: 12000, high: 12 }, events, match }).then(ack => {
      if (judgeWaiter !== waiter || !ack.operationId) return;
      waiter.cancellation = () => void post('api/compare/cancel', { operationId: ack.operationId }).catch(() => {});
      if (signal.aborted) waiter.cancellation();
      else signal.addEventListener('abort', waiter.cancellation, { once: true });
    }).catch(error => { if (judgeWaiter === waiter) settleJudge(error); });
    return answer;
  },
});
translate();
useView(location.hash.slice(1) || 'home');
window.addEventListener('hashchange', () => useView(location.hash.slice(1) || 'home'));
if (offline) {
  void fetch('./data/benchmark.json').then(response => response.ok && response.json()).then(value => {
    if (!value || result) return;
    result = validateRecording(value);
    resultOrigin = 'recordedQnx';
    updateStatus();
    queuePaint();
  }).catch(() => {});
}
