import { statistics } from './measurements.mjs';

// Each pair is English then Japanese. The arena and documentation share the same vocabulary.
const labels = {
  arenaNav: ['Sports Arena', 'スポーツアリーナ'], labNav: ['Real-Time Lab', 'リアルタイム計測ラボ'],
  learnNav: ['Learning Center', '学習センター'], demoNav: ['Judge Demo', '審査員デモ'],
  launchSubtitle: ['Real-Time Sports Lab', 'リアルタイム運動会研究所'],
  launchIntro: ['Race the clock in the arena, then use the same inputs to see what priority inheritance changes on QNX.', 'アリーナでバトンをつなぎ、同じ入力をQNXで再生して、優先度継承が何を変えるか確かめます。'],
  enterArena: ['Enter the arena', 'アリーナに入る'], areaArena: ['Solo, relay and timing practice', 'ソロ・二人リレー・タイミング練習'],
  areaLab: ['Measure and replay QNX scheduling', 'QNXの実測とスケジューリング再生'],
  areaLearn: ['Explore deadlines and native IPC', 'デッドラインとネイティブIPCを学ぶ'],
  fullscreen: ['Fullscreen', '全画面'], reduceMotion: ['Reduce motion', '演出を減らす'],
  arenaIntro: ['At this sports lab, a clean handoff depends on you and the system handling it.', 'ここは近未来のスポーツ研究所。バトンをつなぐには、人のタイミングとシステムの処理がかみ合う必要があります。'],
  gameMode: ['Game mode', 'ゲームモード'], solo: ['Solo Challenge', 'ソロチャレンジ'], relayMode: ['2 Player Relay', '二人プレイリレー'],
  training: ['Training', 'トレーニング'], difficulty: ['Difficulty', '難易度'], easy: ['Easy', '初級'], standard: ['Standard', '中級'], expert: ['Expert', '上級'],
  volume: ['Volume', '音量'], mute: ['Mute', '消音'], unmute: ['Unmute', '消音解除'],
  relayHelp: ['Read the cue, then alternate P1 (A) and P2 (L). Tap the matching pad when it lights up.', '合図を見て P1（A）と P2（L）で交互につなぎます。光った画面ボタンでも操作できます。'],
  soloHelp: ['Press A or tap P1 when the cue enters the handoff window. Consecutive hits build a combo.', '受け渡しの合図が出たら A または画面の P1 を押します。連続成功でコンボが伸びます。'],
  trainingHelp: ['Start when ready. Press A or tap P1 on the cue. A miss leaves the next cue available.', '読み終えたら開始します。合図に合わせて A または P1。失敗しても次の合図から続けられます。'],
  p1Hit: ['P1 · Handoff', 'P1・バトン'], p2Hit: ['P2 · Handoff', 'P2・バトン'],
  liveQnx: ['LIVE QNX', 'LIVE QNX・実測'],
  recordedQnx: ['RECORDED QNX DATA', 'RECORDED QNX DATA・記録済み実測'],
  simulation: ['SIMULATION', 'SIMULATION・模擬'], offlineSource: ['DISCONNECTED', 'DISCONNECTED・未接続'],
  readyUp: ['Get ready', '準備'], resume: ['Resume', '再開'], paused: ['Paused', '一時停止中'],
  raceStart: ['Start match', '試合開始'], raceStop: ['End match', '試合終了'],
  connecting: ['Starting match…', '試合を準備中…'], finishing: ['Reading results…', '成績を取得中…'], finishLine: ['Finish line', 'ゴールへ'],
  perfect: ['PERFECT', 'PERFECT'], great: ['GREAT', 'GREAT'], ok: ['OK', 'OK'], miss: ['MISS', 'MISS'],
  timingOffset: ['Cue offset', '合図との差'], resultTitle: ['Finish report', 'リザルト'], retry: ['Retry', 'リトライ'],
  historyTitle: ['Session & personal records', 'セッションと自己ベスト'], resetSession: ['Clear session scores', 'セッション得点をクリア'],
  trySolo: ['Try Solo Challenge', 'ソロチャレンジへ'], ghostPlay: ['Retry with best ghost', 'ベストのゴーストと再挑戦'],
  endedEarly: ['This run ended early. Partial results are available for review.', '途中終了しました。ここまでの結果を確認できます。'],
  rankExplained: ['Rank measures player timing. Guest deadline misses reduce the awarded points independently.', 'ランクは操作タイミングで評価します。ゲストの期限超過は加点に別途反映します。'],
  totalScore: ['Total score', '合計得点'], bestCombo: ['Longest combo', '最大コンボ'], accuracy: ['Success rate', '成功率'],
  handoffs: ['Handoffs', '受け渡し成功'], bonus: ['Combo bonus', 'コンボボーナス'],
  personalBest: ['Personal best', '自己ベスト'], sessionBest: ['Session best', 'セッションベスト'],
  teamWork: ['Team result', '協力評価'], bothPlayers: ['Both players scored', '二人とも成功'], practiceBoth: ['Practice both turns', '両方の順番を練習'],
  comboGoal: ['Next goal · Five consecutive handoffs', '次の目標・5回連続成功'],
  perfectGoal: ['Next goal · Improve your PERFECT count', '次の目標・PERFECTを増やす'],
  expertGoal: ['Next goal · Repeat a clean run on Expert', '次の目標・上級でも連続成功'],
  startDemo: ['Start walkthrough', 'デモ開始'], stopDemo: ['Stop', '停止'], skip: ['Skip', '次へ'], loop: ['Loop', 'ループ'],
  demoProgress: ['Demo progress', 'デモ進捗'],
  demoIntro: ['A short walkthrough of the handoff, the native IPC trace and the developer workflow.', 'バトンの受け渡しからネイティブIPCの実測、開発者向けの分析までを短時間で紹介します。'],
  learnIntro: ['Explore scheduling with a small model, then inspect the same mechanism on QNX.', '小さなモデルで処理の順番を学び、実際のQNXで同じ仕組みを確認します。'],
  lessonLoad: ['Middle-priority load', '中優先度の負荷'], technologyTitle: ['QNX technology and applications', 'QNXの技術と応用'],
  technologyText: ['MsgSend blocks the client until the server responds. MsgReceive accepts the request, and MsgReply releases the client. The channel flag controls message priority inheritance. This lab schedules these threads with FIFO.', 'MsgSend はサーバーが応答するまでクライアントを待機させます。MsgReceive が要求を受け取り、MsgReply が待機を解除します。チャネルのフラグでメッセージの優先度継承を制御し、実験のスレッドは FIFO で動作します。'],
  applicationText: ['A robot control loop, a controller pipeline and an interactive exhibit can all be fast on average and still miss a critical deadline.', 'ロボットの制御、ゲームの入力、体験型展示では、平均が高速でも重要な処理が期限に間に合わないことがあります。'],
  openEvidence: ['Inspect recorded QNX data', '保存済みのQNX実測を見る'], inspectLive: ['Inspect live comparison', 'いまの実測を調べる'],
  savedExample: ['Load saved QNX run', '保存済み実測を読み込む'],
  cancelRun: ['Cancel experiment', '実験を中止'], cancelled: ['Experiment stopped. Reconnecting the guest…', '実験を中止しました。ゲストに再接続しています…'],
  exportJson: ['Export JSON', 'JSONを出力'], importRun: ['Import JSON', 'JSONを読み込む'],
  nextMiss: ['Next miss', '次の期限超過'], quantileNote: ['p99 uses nearest rank. For fixed benchmarks of up to 80 samples, it equals the maximum. Repeat runs when investigating tail latency.', 'p99は最近順位法です。80標本までの固定ベンチマークでは最大値に一致します。遅延の上側を見るときは実験を繰り返してください。'],
  experimentId: ['Experiment', '実験ID'], measuredSpan: ['Guest span A / B', 'ゲスト内の計測期間 A / B'],
  wokeAt: ['Guest woke', 'ゲスト起床'],
  fasterIpc: ['The inherited IPC returned sooner. The deadline also includes wake latency, so the total miss count can stay the same.', '継承ありではIPCが早く応答しました。期限判定には起床遅延も含まれるため、期限超過数が同じことがあります。'],
  utc: ['Start (UTC)', '開始（UTC）'], notRecorded: ['Unavailable in this recording', 'この記録に情報なし'],
  imported: ['Imported QNX data · file provenance unverified', '読み込んだQNXデータ・出所未検証'],
  offlineScore: ['This match is scored in your browser. The lab can replay a separate QNX recording.', 'この試合はブラウザで採点します。ラボでは別のQNX実測記録を再生できます。'],
  guide4: ['A deadline is when work must finish. Jitter is variation in timing. Change the teaching model below, then inspect guest measurements in the lab.', 'デッドラインは処理を終える期限で、ジッターは時刻のばらつきです。下の模擬教材で条件を変え、実測は計測ラボで確認できます。'],
  chartType: ['Chart', 'グラフ'], timeSeries: ['Time series', '時系列'], histogram: ['Histogram', 'ヒストグラム'],
};

const steps = [
  [
    ['Deadline Lens', 'Deadline Lens'],
    ['A developer tool for measuring real-time behavior, with a playable sports lab.', 'リアルタイム処理を計測できる開発者ツールと、その違いを体験できるスポーツ研究所です。'],
  ],
  [
    ['Fast enough, every time', '毎回、期限に間に合うか'],
    ['A fast average can hide a missed deadline. A 10 ms processing period makes that difference measurable.', '平均が速くても、期限を超える処理は隠れます。10 msの処理周期で、その違いを数値にします。'],
  ],
  [
    ['Watch the handoff', 'バトンをつなぐ'],
    ['Two scripted player inputs go to the real QNX workload when it is available. The keyboard recording below came from a completed relay.', 'QNXに接続できるとき、用意した二人分の入力を実際のゲストに送ります。下の記録はキーボードで完走したリレーです。'],
  ],
  [
    ['Follow the native message', 'ネイティブメッセージを追う'],
    ['The high-priority client calls MsgSend. The receiver accepts the request with MsgReceive and completes it with MsgReply.', '高優先度のクライアントが MsgSend を実行し、受信側が MsgReceive で受け取り、MsgReply で完了します。'],
  ],
  [
    ['Replay the same input twice', '同じ入力を2回再生'],
    ['Both conditions have the same input offsets, FIFO priorities and CPU load. The channel flag controls priority inheritance.', '両条件で入力時刻、FIFO優先度、CPU負荷をそろえます。優先度継承はチャネルのフラグで切り替えます。'],
  ],
  [
    ['See the deadline', '期限超過を見える形に'],
    ['In the fixed run, the medium task can run while the client waits. In the inherited run, QNX raises the receiver’s effective priority.', '固定優先度ではクライアントの待機中に中優先度の処理が実行されます。継承を有効にすると、QNXが受信側の実効優先度を引き上げます。'],
  ],
  [
    ['From handoff to diagnosis', '受け渡しから原因の特定へ'],
    ['Step through real guest timestamps, compare distributions and export the conditions and raw values for another run.', 'ゲストの実測時刻を1件ずつ追い、遅延の分布を比較し、再実験に使う条件と生データを出力できます。'],
  ],
  [
    ['Take the experiment further', '次の実験へ'],
    ['Try it with a robot control loop, game input or an exhibit that needs consistent timing. Created by Kato / 果糖.', '安定したタイミングを要するロボット制御、ゲーム入力、体験型展示へ応用できます。Created by Kato / 果糖。'],
  ],
];

export function experienceWord(key, lang) { return labels[key]?.[lang === 'ja' ? 1 : 0]; }

export function mountExperience({ $, t, getLanguage, loadSaved, loadBenchmark, runLive, isConnected, offline }) {
  let phase = 'idle';
  let elapsed = 0;
  let start = 0;
  let timer;
  let bundle;
  let live;
  let generation = 0;
  let liveAttempt;
  let active = false;
  let paintedKey;
  const segment = 9000;
  const total = steps.length * segment;
  const translate = pair => pair[getLanguage() === 'ja' ? 1 : 0];

  function teach() {
    const load = +$('lesson-load').value;
    const inherit = $('lesson-inherit').checked;
    const guestWork = 3;
    const finish = inherit ? guestWork : load + guestWork;
    const deadline = 10;
    $('lesson-value').textContent = load + ' ms';
    const plan = inherit ? [[t('low'), guestWork], [t('medium'), load]] : [[t('medium'), load], [t('low'), guestWork]];
    $('lesson-track').replaceChildren();
    for (const [task, duration] of plan) {
      if (!duration) continue;
      const bar = document.createElement('span');
      bar.textContent = task + ' · ' + duration + ' ms';
      bar.style.setProperty('--work', duration);
      $('lesson-track').append(bar);
    }
    $('lesson-result').textContent = t('finished') + ' ' + finish + ' ms · ' + t('due') + ' ' + deadline + ' ms · ' +
      t(finish > deadline ? 'yes' : 'no');
  }

  function visual(index, result) {
    const frame = $('demo-visual');
    frame.replaceChildren();
    frame.dataset.scene = index;
    if (!result || index < 2 || index === 7) return;
    const list = document.createElement('div');
    list.className = 'demo-readout';
    if (index === 2 || index === 3) {
      const events = index === 2 ? bundle?.live?.rows : result.runs.inherit;
      for (const row of (events ?? []).slice(0, 2)) {
        const line = document.createElement('p');
        line.textContent = `P${row.player} · ${(row.inputUs / 1e6).toFixed(3)} s → ${(row.ipcUs / 1000).toFixed(3)} ms IPC · +${row.points}`;
        list.append(line);
      }
    } else {
      for (const mode of ['fixed', 'inherit']) {
        const rows = result.runs[mode];
        const position = index === 5 ? Math.min(rows.length - 1, Math.floor((elapsed % segment) / 3000)) : 0;
        const row = rows[position];
        const line = document.createElement('p');
        line.className = mode === 'fixed' ? 'a' : 'b';
        const value = index === 5 && row
          ? `${t('effective')} ${row.priority} · ${t(row.miss ? 'yes' : 'no')} · +${row.points}`
          : `${t('misses')} ${rows.filter(row => row.miss).length}/${rows.length} · p99 ${(statistics(rows, 'ipcUs').p99 / 1000).toFixed(3)} ms`;
        line.textContent = `${mode === 'fixed' ? 'A' : 'B'} · ${t(mode)}\n${value}`;
        list.append(line);
      }
    }
    frame.append(list);
  }

  function paint() {
    const index = Math.min(steps.length - 1, Math.floor(elapsed / segment));
    const measured = index === 2 ? bundle?.comparison : live ?? bundle?.comparison;
    const provenance = index === 2 ? bundle && 'recordedQnx'
      : live && isConnected() ? 'liveQnx' : live || bundle ? 'recordedQnx' : 'offlineSource';
    $('demo-source').textContent = t(provenance || 'offlineSource');
    $('demo-source').dataset.origin = provenance || 'offlineSource';
    $('demo-index').textContent = (index + 1) + ' / ' + steps.length;
    $('demo-title').textContent = translate(steps[index][0]);
    $('demo-text').textContent = translate(steps[index][1]);
    $('demo-progress').value = 100 * elapsed / total;
    $('demo-pause').disabled = !['playing', 'paused'].includes(phase);
    $('demo-pause').textContent = t(phase === 'paused' ? 'resume' : 'pause');
    $('demo-start').disabled = phase === 'playing';
    $('demo-open').textContent = t(live && isConnected() ? 'inspectLive' : 'openEvidence');
    const key = [index, provenance, getLanguage(), index === 5 ? Math.floor((elapsed % segment) / 3000) : 0].join('/');
    if (key !== paintedKey) {
      visual(index, measured);
      paintedKey = key;
    }
  }

  function tick() {
    if (phase !== 'playing') return;
    elapsed = Math.min(total, performance.now() - start);
    if (elapsed >= total) {
      if ($('demo-loop').checked && active) {
        elapsed = 0;
        start = performance.now();
      } else phase = 'done';
    }
    paint();
    if (phase === 'playing') timer = setTimeout(tick, 200);
  }

  function begin() {
    clearTimeout(timer);
    const run = ++generation;
    phase = 'playing';
    elapsed = 0;
    start = performance.now();
    live = undefined;
    liveAttempt?.abort();
    liveAttempt = new AbortController();
    if (!offline) void runLive(liveAttempt.signal).then(result => {
      if (run === generation && result) { live = result; paintedKey = undefined; paint(); }
    }).catch(() => {});
    tick();
  }

  function toggle() {
    if (phase === 'playing') {
      clearTimeout(timer);
      phase = 'paused';
    } else if (phase === 'paused') {
      phase = 'playing';
      start = performance.now() - elapsed;
      tick();
    }
    paint();
  }

  $('lesson-load').addEventListener('input', teach);
  $('lesson-inherit').addEventListener('change', teach);
  $('lesson-show').addEventListener('click', loadBenchmark);
  $('demo-open').addEventListener('click', () => loadSaved(live ?? bundle?.comparison, Boolean(live)));
  $('demo-start').addEventListener('click', begin);
  $('demo-pause').addEventListener('click', toggle);
  $('demo-next').addEventListener('click', () => {
    elapsed = Math.min(total - 1, (Math.floor(elapsed / segment) + 1) * segment);
    if (phase === 'playing') start = performance.now() - elapsed;
    paint();
  });
  $('demo-stop').addEventListener('click', () => {
    generation++;
    liveAttempt?.abort();
    clearTimeout(timer);
    phase = 'idle';
    elapsed = 0;
    paint();
  });
  void fetch('./data/relay.json').then(response => {
    if (!response.ok) throw new Error('Recording unavailable');
    return response.json();
  }).then(value => { bundle = value; paintedKey = undefined; paint(); }).catch(() => {});

  return {
    render() { teach(); paint(); },
    show() { active = true; paint(); },
    hide() { active = false; if (phase === 'playing') toggle(); },
  };
}
