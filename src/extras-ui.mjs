import { simulatePair } from './model.mjs';
import { summary } from './metrics.mjs';
import { mapInput } from './controller.mjs';
import { DIFFICULTIES, makeGame, tickGame, hitGame, resultFor, localDay, recordScore, leaderBoard } from './exhibit.mjs';

const sceneRobot = '<svg viewBox="0 0 920 410" aria-hidden="true"><defs><pattern id="robotGrid" width="38" height="38" patternUnits="userSpaceOnUse"><path class="gridline" d="M 38 0 H0 V38" fill="none"/></pattern></defs><path fill="url(#robotGrid)" d="M0 0h920v410H0z"/><path fill="#1c344d" d="M100 320h720v33H100z"/><path fill="#1f4c62" d="M455 318h150l-16-40H470z"/><g class="robot" stroke-linecap="round"><path d="M520 280 405 154l-125 46" fill="none" stroke="#23829c" stroke-width="43"/><path d="M520 280 405 154l-125 46" fill="none" stroke="#75e8f4" stroke-width="8"/><circle cx="405" cy="154" r="24" fill="#172d48" stroke="#89eef8" stroke-width="6"/><path d="M278 199v29m-18 13 18-14 18 14" fill="none" stroke="#f6a86f" stroke-width="9"/></g><path fill="#e88752" d="M235 276h70v44h-70z"/><circle class="status-lamp" cx="740" cy="257" r="13" fill="#71ead5"/><path d="M740 270v50" stroke="#a2bdce" stroke-width="6"/></svg>';
const sceneConveyor = '<svg viewBox="0 0 920 410" aria-hidden="true"><path fill="#142a42" d="M0 294h920v116H0z"/><path d="M108 300h658l60-88H169Z" fill="#284660" stroke="#65a7c1" stroke-width="4"/><path d="M166 223h650M158 237h649M149 251h648M140 265h648M131 279h647" stroke="#142a42" stroke-width="3"/><path d="M169 275v-150h120v110m390 21v-91h115v52" fill="none" stroke="#6089a6" stroke-width="9"/><circle class="status-lamp" cx="229" cy="125" r="10" fill="#71ead5"/><path class="parcel" fill="#ef945d" stroke="#ffcb91" stroke-width="4" d="M216 268v-55l64-18 37 22v51l-57 19z"/><path d="m719 215 38-50 49 37" fill="none" stroke="#7cedfa" stroke-width="5"/><path d="M147 302v42m564-42v42m73-66v37" stroke="#6089a6" stroke-width="9"/></svg>';
const sceneTrack = '<svg viewBox="0 0 920 360" aria-hidden="true"><defs><linearGradient id="trackSky" x2="0" y2="1"><stop stop-color="#18283f"/><stop offset="1" stop-color="#0c1126"/></linearGradient><pattern id="trackSeats" width="25" height="14" patternUnits="userSpaceOnUse"><rect x="3" y="7" width="12" height="3" rx="1" fill="#54718c"/></pattern></defs><path fill="url(#trackSky)" d="M0 0h920v360H0z"/><path fill="url(#trackSeats)" d="M0 105 314 157h270l336-47v102H0z"/><path fill="#2b405d" d="M0 347 340 192h240l340 155v13H0z"/><path d="M0 348 340 192m-60 168 122-168m235 168L515 192m402 157L580 192" stroke="#7ba3bc" stroke-width="3"/><path d="M143 282h625" stroke="#1eeee5" stroke-width="5" stroke-dasharray="9 9"/><path d="M0 315h920" stroke="#fff" stroke-width="4" stroke-dasharray="20 16" opacity=".45"/><g class="runner r1" transform="translate(360 224)" stroke-linecap="round" stroke="#9bfff6" stroke-width="10"><path d="m0 0-7 43 32 33m-32-33-31 39M-6 13l-27 25m28-23 24 10 17-17" fill="none"/><circle cy="-18" r="12" fill="#114d65" stroke-width="4"/></g><g class="runner r2" transform="translate(559 224)" stroke-linecap="round" stroke="#ffc491" stroke-width="10"><path d="m0 0-7 43 29 35m-29-35-31 36m34-64-27 20m29-22 24 17 12-17" fill="none"/><circle cy="-18" r="12" fill="#80584b" stroke-width="4"/></g><circle class="baton" cx="396" cy="228" r="7" fill="#fff4a8"/></svg>';

export function mountTwins(root, t, current, preset) {
  root.innerHTML = '<section class="panel"><div class="section-top"><div><h2 id="twinHeading"></h2><p id="twinIntro"></p></div><span class="badge simulation">SIMULATION</span></div><div class="actions"><button class="outline" id="robotType" type="button"></button><button class="outline" id="conveyorType" type="button"></button><label><span id="twinCondition"></span><select id="twinCase"><option value="a">A</option><option value="b">B</option></select></label><label><span id="twinSampleLabel"></span><input id="twinSample" type="number" min="1" value="1"></label><button id="twinPlay" type="button"></button></div><div id="twinScene" class="scene"></div><ol id="twinSteps" class="steps"></ol><p id="twinState" aria-live="polite"></p></section>';
  const $ = id => root.querySelector('#' + id);
  const lessonLinks = document.createElement('div');
  lessonLinks.className = 'actions spaced';
  lessonLinks.innerHTML = '<a class="outline" href="./docs/codelab-en.html">English Codelab</a><a class="outline" href="./docs/codelab-ja.html" hreflang="ja">日本語Codelab</a>';
  $('twinIntro').after(lessonLinks);
  let type = 'robot', frame = 0, start = null, elapsed = 0;
  const example = simulatePair(preset('inversion'));
  const ms = value => value === null ? '—' : (value / 1000).toFixed(3) + ' ms';
  const get = () => {
    const pair = current(), condition = $('twinCase').value;
    const model = pair?.[condition] ?? example[condition];
    const index = Math.min(model.samples.length - 1, Math.max(0, Math.trunc($('twinSample').valueAsNumber || 1) - 1));
    return { row: model.samples[index], count: model.samples.length, source: model.source };
  };
  function halt() {
    cancelAnimationFrame(frame);
    frame = 0; start = null; elapsed = 0;
  }
  function draw() {
    const selected = get(), row = selected.row;
    const source = selected.source === 'live-qnx' ? 'LIVE QNX' : selected.source === 'recorded-qnx' ? 'RECORDED QNX'
      : selected.source === 'imported-qnx' ? 'IMPORTED DATA' : '';
    root.querySelector('.badge').textContent = 'SIMULATION' + (source ? ' · ' + source : '');
    $('twinSample').max = selected.count;
    if (!row) { $('twinSteps').replaceChildren(); $('twinState').textContent = t('No sample data', '標本なし'); return; }
    const delta = x => x == null ? null : x - row.releaseUs;
    const horizon = Math.max(delta(row.deadlineUs), row.elapsedUs ?? 0, 1);
    const time = elapsed * horizon;
    const late = row.missed && time >= delta(row.deadlineUs);
    const scene = $('twinScene');
    scene.classList.toggle('stop', late);
    const reply = row.elapsedUs;
    const motion = reply == null || row.missed && type === 'robot' ? 0 : Math.max(0, Math.min(1, (elapsed - .78 * reply / horizon) * 4.6));
    scene.style.setProperty('--pose', 36 * motion);
    scene.style.setProperty('--travel', 420 * motion);
    const steps = [[t('Sensor trigger (illustration)','センサー入力（図解）'),0], [t('Issue command','指令発行'), delta(row.sendAtUs)],
      [t('Wake / dispatch','起床・処理待ち'), delta(row.wakeAtUs)],
      [t('Service starts','処理開始'), delta(row.receiveAtUs)], [t('Reply','処理完了・応答'), row.elapsedUs], [t('Deadline','期限'), delta(row.deadlineUs)]];
    for (const [index, [name, value]] of steps.entries()) {
      let item = $('twinSteps').children[index];
      if (!item) { item = document.createElement('li'); $('twinSteps').append(item); }
      const label = name + ' · ' + ms(value);
      if (item.textContent !== label) item.textContent = label;
      item.classList.toggle('current', value !== null && elapsed > 0 && value <= time);
    }
    const status = late ? type === 'robot' ? t('Deadline missed · illustrative stop', '期限超過 · 停止の図解') :
      t('Deadline missed · illustrative sorting delay', '期限超過 · 仕分け遅れの図解')
      : elapsed >= 1 ? t('Reply within the deadline', '期限内に応答') : t('Command sequence · time expanded for teaching', '指令の流れ · 教材用に時間を拡大');
    if ($('twinState').textContent !== status) $('twinState').textContent = status;
  }
  function setScene() {
    $('twinScene').innerHTML = type === 'robot' ? sceneRobot : sceneConveyor;
    $('robotType').setAttribute('aria-pressed', String(type === 'robot'));
    $('conveyorType').setAttribute('aria-pressed', String(type === 'conveyor'));
    draw();
  }
  function animate(now) {
    start ??= now;
    elapsed = Math.min((now - start) / 4700, 1);
    draw();
    frame = elapsed < 1 ? requestAnimationFrame(animate) : 0;
  }
  $('twinPlay').onclick = () => { halt(); frame = requestAnimationFrame(animate); };
  $('twinCase').onchange = $('twinSample').onchange = () => { halt(); draw(); };
  $('robotType').onclick = () => { halt(); type = 'robot'; setScene(); };
  $('conveyorType').onclick = () => { halt(); type = 'conveyor'; setScene(); };
  function translate() {
    $('twinHeading').textContent = t('Industrial Digital Twin','ロボット・搬送システム');
    $('twinIntro').textContent = t('This educational simulation animates the selected lab timing. Compare the same input in A and B. The animation illustrates a machine response.', 'ラボで選んだタイミングを使った教育用シミュレーションです。AとBで同じ入力を見比べ、機械の応答を図解します。');
    $('robotType').textContent = t('Robot arm','ロボットアーム');
    $('conveyorType').textContent = t('Conveyor','搬送ライン');
    $('twinCondition').textContent = t('Condition','条件');
    $('twinSampleLabel').textContent = t('Sample','標本');
    $('twinPlay').textContent = t('Play command','指令を再生');
    draw();
  }
  setScene(); translate();
  return { translate, refresh() { halt(); draw(); } };
}

export function mountExhibit(root, t, goLab, goDemo) {
  root.innerHTML = '<section class="panel"><div class="section-top"><div><h2 id="exTitle"></h2><p id="exIntro"></p></div><span class="badge simulation">HOST-SIDE TEST · BROWSER SCORING</span></div><div class="fields"><label><span id="exMode"></span><select id="exModeInput"><option value="solo">Solo</option><option value="relay">2-player relay</option><option value="practice">Practice</option></select></label><label><span id="exDuration"></span><select id="exSeconds"><option>30</option><option>60</option></select></label><label><span id="exDifficulty"></span><select id="exLevel"></select></label><label><span id="exResultPeriod"></span><input id="exResults" type="number" min="3" max="30" value="12"></label><label><span id="exReduced"></span><select id="exMotion"><option value="normal">Normal</option><option value="reduced">Low motion</option></select></label><label><span id="exVolumeLabel"></span><input id="exVolume" type="range" min="0" max="100" value="0"></label></div><div class="scene exhibit-track" id="exScene"></div><div class="game-hud"><div><span id="exClockLabel"></span><strong id="exClock">30</strong></div><div><span id="exScoreLabel"></span><strong id="exScore">0</strong></div><div><span id="exComboLabel"></span><strong id="exCombo">0</strong></div><div><span id="exBestLabel"></span><strong id="exBest">0</strong></div></div><p id="exStatus" aria-live="polite"></p><div class="pads"><button id="exP1" type="button">P1 · A</button><button id="exP2" type="button">P2 · L</button></div><div class="actions spaced"><button id="exStart" type="button"></button><button id="exPause" type="button" class="outline"></button><button id="exFull" type="button" class="outline"></button><button id="exDemo" type="button" class="outline"></button><button id="exLab" type="button" class="outline"></button></div><h3 id="exRanking"></h3><ol id="exBoard" class="score-list"></ol><button id="exClear" class="outline" type="button"></button></section>';
  const $ = id => root.querySelector('#' + id);
  $('exScene').innerHTML = sceneTrack;
  const levelLabels = [['Beginner','初級'], ['Standard','中級'], ['Advanced','上級']];
  for (const id of DIFFICULTIES) { const option = document.createElement('option'); option.value = id; $('exLevel').append(option); }
  const storageKey = 'deadline-lens:r3:exhibit';
  const keys = new Set();
  let audio = null;
  function tone(hz, duration = .12) {
    const volume = $('exVolume').valueAsNumber / 100;
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!volume || !Audio) return;
    try {
      audio ??= new Audio();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const osc = audio.createOscillator(), amp = audio.createGain(), now = audio.currentTime;
      osc.frequency.value = hz;
      amp.gain.setValueAtTime(.001, now);
      amp.gain.linearRampToValueAtTime(.08 * volume, now + .018);
      amp.gain.exponentialRampToValueAtTime(.001, now + duration);
      osc.connect(amp).connect(audio.destination); osc.start(now); osc.stop(now + duration);
    } catch { /* Sound is optional. */ }
  }
  let scores = [], game = null, frame = 0, feedback = '', until = 0, sessionBest = 0, lastCue = null;
  let clearUntil = 0, storageFailed = false, phase = 'ready', pauseAt = null, lastCount = 0;
  try { const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); if (Array.isArray(saved)) scores = saved.slice(-100); } catch {}
  const config = () => ({ seconds: Number($('exSeconds').value), mode: $('exModeInput').value,
    level: $('exLevel').value, resultsSeconds: Math.min(30, Math.max(3, Math.trunc($('exResults').valueAsNumber || 12))) });
  function put(id, content) { if ($(id).textContent !== String(content)) $(id).textContent = content; }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(scores)); storageFailed = false; }
    catch { storageFailed = true; }
  }
  function leaderboard() {
    const board = leaderBoard(scores, config(), localDay());
    $('exBoard').replaceChildren(...board.map(row => {
      const item = document.createElement('li');
      item.textContent = '#' + String(row.player).padStart(2, '0') + ' · ' + row.score + ' · ' + row.rank;
      return item;
    }));
  }
  function update(now) {
    frame = 0;
    if (!game || pauseAt !== null) return;
    const tick = tickGame(game, now);
    if (tick === 'finish' && phase !== 'finish') {
      const result = resultFor(game);
      phase = 'finish';
      tone(520,.23);
      if (result.config.mode!=='practice') sessionBest = Math.max(sessionBest,result.score);
      if (result.config.mode!=='practice') { scores = recordScore(scores, result, localDay()); save(); }
      leaderboard();
    }
    const remaining = Math.max(0, Math.ceil((game.finish - Math.max(now, game.start)) / 1000));
    const count = tick === 'countdown' ? Math.max(1, Math.ceil((game.start - now) / 1000)) : 0;
    if (count !== lastCount && count > 0) tone(400 + (3-count)*100);
    if (!count && lastCount) tone(820,.2);
    lastCount = count;
    put('exClock', count || remaining);
    put('exScore', game.score); put('exCombo', game.combo); put('exBest', sessionBest);
    const cue = game.cues[game.cursor];
    const target = tick === 'playing' && cue?.grade === null && Math.abs(now - game.start - cue.time) <= 150 ? cue.player : 0;
    for (const player of [1, 2]) $('exP' + player).classList.toggle('cue', target === player);
    $('exScene').classList.toggle('running', tick === 'playing');
    $('exScene').classList.toggle('baton-two', cue?.player === 2);
    $('exScene').classList.toggle('final-ten', tick === 'playing' && remaining <= 10);
    if (tick === 'finish') {
      const r = resultFor(game);
      put('exStatus', 'FINISH · ' + r.rank + ' · ' + r.success + '/' + r.cues + ' · ' +
        (r.winner ? 'MVP P' + r.winner : t('Tie','同点')) + (storageFailed ? t(' · Storage unavailable',' · 保存不可') : ''));
      if (now - game.completedAt >= 1000 * game.config.resultsSeconds) { reset(); return; }
    } else if (tick === 'countdown') put('exStatus', t('Get ready','スタート準備'));
    else if (now - game.start < 730) put('exStatus', 'GO!');
    else if (now < until) put('exStatus', feedback);
    else if (target) put('exStatus', 'P' + target + ' · ' + t('Baton zone','受け渡しゾーン'));
    else if (target !== lastCue || now - game.start < 1300 || !['P1','P2'].includes($('exStatus').textContent.slice(0, 2))) {
      put('exStatus', t('Watch for the highlighted pad','光るパッドに合わせて入力'));
    }
    lastCue = target;
    frame = requestAnimationFrame(update);
  }
  function reset() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0; phase = 'ready'; game = null; until = 0; lastCue = null; pauseAt = null; lastCount = 0;
    $('exPause').disabled = true;
    put('exPause', t('Pause','一時停止'));
    $('exScene').classList.remove('running','baton-two','final-ten');
    for (const player of [1, 2]) $('exP' + player).classList.remove('cue');
    put('exClock', config().seconds); put('exScore', 0); put('exCombo', 0);
    put('exStatus', t('Read the controls, then press Start.','操作を確認して START を押してください。'));
    put('exStart', t('Start','スタート'));
  }
  const start = () => {
    reset(); game = makeGame(config(), performance.now()); phase = 'countdown';
    $('exPause').disabled = false;
    put('exStart', t('Restart','リスタート')); tone(320); frame = requestAnimationFrame(update);
  };
  const input = (player, source) => {
    if (!game || phase === 'finish' || root.hidden || pauseAt !== null) return;
    const action = mapInput({ player, source, at: performance.now(), clock: 'host-monotonic' });
    const now = action.at, hit = hitGame(game, now, action.player);
    if (hit.grade === 'ignored') return;
    feedback = 'P' + player + ' · ' + hit.grade.toUpperCase() + ' · +' + hit.points;
    until = now + 600;
    tone(hit.grade === 'perfect' ? 900 : 620);
  };
  $('exStart').onclick = start;
  $('exPause').onclick = () => {
    if (!game || phase === 'finish') return;
    if (pauseAt === null) {
      pauseAt = performance.now(); cancelAnimationFrame(frame); frame = 0;
      $('exScene').classList.remove('running');
      put('exStatus', t('Paused','一時停止中')); put('exPause', t('Resume','再開'));
    } else {
      const held = performance.now() - pauseAt;
      game.start += held; game.finish += held; until += held;
      pauseAt = null; put('exPause', t('Pause','一時停止'));
      frame = requestAnimationFrame(update);
    }
  };
  $('exP1').onclick = () => input(1, 'touch'); $('exP2').onclick = () => input(2, 'touch');
  const relayKey = event => event.code === 'KeyA' || event.key?.toLowerCase() === 'a' ? 'a'
    : event.code === 'KeyL' || event.key?.toLowerCase() === 'l' ? 'l' : null;
  document.addEventListener('keydown', event => {
    const key = relayKey(event);
    if (!key || event.repeat || keys.has(key) || root.hidden || event.target.closest?.('input, select, textarea')) return;
    keys.add(key); input(key === 'a' ? 1 : 2, 'keyboard');
  });
  document.addEventListener('keyup', event => keys.delete(relayKey(event)));
  addEventListener('blur', () => keys.clear());
  $('exDemo').onclick = () => { reset(); goDemo(); };
  $('exLab').onclick = () => { reset(); goLab(); };
  $('exFull').onclick = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await root.requestFullscreen(); }
    catch { put('exStatus', t('Full screen unavailable.','全画面表示を利用できません。')); }
  };
  for (const id of ['exSeconds','exModeInput','exLevel','exResults']) $(id).onchange = () => { reset(); leaderboard(); };
  $('exMotion').onchange = () => $('exScene').classList.toggle('reduced', $('exMotion').value === 'reduced');
  $('exClear').onclick = () => {
    const now = performance.now();
    if (now > clearUntil || clearUntil === 0) {
      clearUntil = now + 5000; put('exClear', t('Click again within 5 s to clear today','5秒以内にもう一度押すと今日の記録を消去'));
      setTimeout(() => { if (performance.now() >= clearUntil) put('exClear', t('Clear today’s scores','今日の記録を消去')); }, 5100);
      return;
    }
    clearUntil = 0; scores = scores.filter(row => row?.day !== localDay()); save(); leaderboard();
    put('exClear', t('Clear today’s scores','今日の記録を消去'));
  };
  function translate() {
    for (const [id, en, ja] of [
      ['exTitle','Exhibition relay','展示リレー'], ['exIntro','Tap the highlighted pad, or use A / L. A 3-second countdown starts after you press Start.','パッドが光ったらタップするか、A / L を押します。スタートを押すと3秒のカウントダウンが始まります。'],
      ['exMode','Mode','モード'], ['exDuration','Round length (s)','ラウンド時間 (秒)'], ['exDifficulty','Difficulty','難易度'],
      ['exResultPeriod','Results hold (s)','結果表示 (秒)'], ['exVolumeLabel','Sound volume (0 = mute)','効果音 (0でミュート)'], ['exReduced','Effects','演出'], ['exClockLabel','Time (s)','時間 (秒)'],
      ['exScoreLabel','Score','スコア'], ['exComboLabel','Combo','コンボ'], ['exBestLabel','Session best','セッションベスト'],
      ['exFull','Full screen','全画面'], ['exDemo','Judge demo','審査員デモ'], ['exLab','Lab','実験ラボ'],
      ['exRanking','Today’s rankings','今日のランキング'], ['exClear','Clear today’s scores','今日の記録を消去']]) put(id,t(en,ja));
    $('exModeInput').options[0].textContent = t('Solo','1人');
    $('exModeInput').options[1].textContent = t('2-player relay','2人リレー');
    $('exModeInput').options[2].textContent = t('Practice · unranked','練習 · ランキング対象外');
    $('exMotion').options[0].textContent = t('Normal','標準');
    $('exMotion').options[1].textContent = t('Low motion','演出を軽減');
    levelLabels.forEach(([en,ja],i) => $('exLevel').options[i].textContent = t(en,ja));
    put('exPause', pauseAt === null ? t('Pause','一時停止') : t('Resume','再開'));
    if (phase === 'ready') reset();
  }
  translate(); leaderboard();
  return { translate, reset };
}

const demoFrames = [
  [9,'Fast is not enough.','速さだけでは、間に合わない。','Every deadline matters. Reproduce a late response, inspect its cause, and decide whether the next build passes.','必要なのは期限内の応答。遅れを再現し、原因を調べ、次のビルドを判定します。'],
  [12,'Reproduce the miss','期限超過を再現','Start One-Click Diagnosis. Keep the releases, priorities and workload matched. Read the fixed-priority miss count first.','ワンクリック診断を実行し、入力・優先度・負荷をそろえます。まず固定優先度で超過件数を見ます。'],
  [12,'Diagnose, then open the trace','診断から時系列を開く','Deadline Doctor suggests what to inspect. Time Microscope matches that input ID and shows when the client blocks and the receiver runs.','Doctorで調べる候補を見つけ、同じ入力IDのクライアントの待機とサーバーの実行を時系列で確認します。'],
  [12,'Apply inheritance and compare','優先度継承を適用して比較','Toggle only server priority inheritance. A lower IPC time can still leave a wake delay. Read the outcome and the component that consumed the deadline.','優先度継承だけを切り替えます。IPCが短縮しても起床遅延が残る場合があります。超過件数と遅れた区間を見ます。'],
  [10,'Keep a performance budget','性能予算を設ける','A shorter IPC response can leave a late wake. Save a baseline so the next run can fail a declared budget.','IPCが短くなっても起床遅延が残ることがあります。基準と予算を保存して、次回の性能悪化を検出します。'],
  [13,'Bring your own QNX app','自分のQNXプログラムを分析','The Deadline Lens SDK adds timing markers to independent C or C++ programs. Open the measured sensor or IPC example and diagnose a late input.','独自SDKでC/C++プログラムを計測できます。センサーやIPCの実測例を開き、遅れた入力を診断します。'],
  [10,'Replay the race or follow the Codelab','ゲームを再分析し、教材で学ぶ','Replay the same Sports Arena inputs under two QNX policies, or follow the ten-lesson Codelab. Created by Kato / 果糖.','ゲームの同一入力をQNXで比較し、10レッスンの教材で再現できます。Created by Kato / 果糖.'],
];
const total = demoFrames.reduce((sum,row) => sum+row[0], 0);
export function mountDemo(root, t, pair, openTrace, livePair, openSdk) {
  root.innerHTML = '<section class="panel"><div class="section-top"><div><h2 id="demoTitle"></h2><p id="demoSub"></p></div><span class="badge simulation" id="demoSource">SIMULATION</span></div><progress id="demoProgress" max="68" value="0"></progress><div class="demo-card"><span id="stepBadge"></span><h3 id="stepTitle"></h3><p id="stepText"></p><p id="stepSample"></p></div><div class="actions"><button id="demoStart" type="button"></button><button id="demoPause" type="button" class="outline"></button><button id="demoSkip" type="button" class="outline"></button><button id="demoStop" type="button" class="outline"></button><button id="demoTrace" type="button" class="outline"></button><label><input id="demoLoop" type="checkbox"> <span id="demoLoopText"></span></label></div></section>';
  const $ = id => root.querySelector('#' + id);
  const sdk = document.createElement('button');
  sdk.type = 'button'; sdk.className = 'outline'; sdk.onclick = openSdk;
  $('demoTrace').after(sdk);
  let elapsed = 0, since = null, timer = 0, step = 0;
  function render() {
    $('demoProgress').value = elapsed;
    const row = demoFrames[step], data = pair();
    $('stepBadge').textContent = String(step+1).padStart(2,'0') + ' / ' + String(demoFrames.length).padStart(2,'0');
    $('stepTitle').textContent = t(row[1],row[2]); $('stepText').textContent = t(row[3],row[4]);
    const model = data?.a?.source === 'educational-simulation' && data?.b?.source === 'educational-simulation';
    $('demoSource').textContent = model ? 'SIMULATION' : livePair() ? 'LIVE QNX' : data?.a?.source === 'imported-qnx' ? 'IMPORTED DATA' : 'RECORDED QNX';
    if (data?.a && data?.b && [1,2,3].includes(step)) {
      const a = summary(data.a), b = summary(data.b);
      $('stepSample').textContent = t('Deadline misses','期限超過') + ' · A ' + a.misses + '/' + a.count + ' · B ' + b.misses + '/' + b.count;
    } else $('stepSample').textContent = '';
  }
  function select() {
    let edge = 0;
    const next = demoFrames.findIndex(row => { edge += row[0]; return elapsed < edge; });
    const index = next < 0 ? demoFrames.length - 1 : next;
    if (index !== step) { step = index; render(); }
    $('demoProgress').value = elapsed;
  }
  function pause() {
    if (timer) cancelAnimationFrame(timer);
    timer = 0; since = null; translate();
  }
  function tick(now) {
    if (since !== null) elapsed = Math.min(total, elapsed + Math.max(0, now - since)/1000);
    since = now;
    if (elapsed >= total && $('demoLoop').checked) elapsed = 0;
    select();
    if (elapsed < total) timer = requestAnimationFrame(tick);
    else pause();
  }
  function play() {
    if (timer) return;
    if (elapsed === total) elapsed = 0;
    since = null; timer = requestAnimationFrame(tick); select(); translate();
  }
  $('demoStart').onclick = () => { pause(); elapsed = 0; step = 0; play(); };
  $('demoPause').onclick = () => { if (timer) pause(); else play(); };
  $('demoStop').onclick = () => { pause(); elapsed = 0; step = 0; render(); };
  $('demoSkip').onclick = () => { elapsed = demoFrames.slice(0,step + 1).reduce((sum,row) => sum+row[0],0); select(); };
  $('demoTrace').onclick = openTrace;
  $('demoProgress').max = total;
  function translate() {
    $('demoTitle').textContent = t('Judge demo','審査員デモ');
    $('demoSub').textContent = t('A 78-second tour from a real-time deadline miss to an external application capture.', '期限超過の再現から外部プログラムの計測までを78秒で紹介します。');
    $('demoStart').textContent = t('Start over','最初から');
    $('demoPause').textContent = timer ? t('Pause','一時停止') : t('Resume','再開');
    $('demoSkip').textContent = t('Skip','次へ');
    $('demoStop').textContent = t('Stop','停止');
    $('demoTrace').textContent = t('Open Time Microscope','時間の顕微鏡を開く');
    sdk.textContent = t('Analyze Your App','自分のQNXプログラムを分析');
    $('demoLoopText').textContent = t('Loop','ループ');
    render();
  }
  translate();
  return { translate, pause, play };
}

