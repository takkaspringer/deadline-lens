import { achievements, cueFor, gameStats, judgeInput, matchConfig, technicalRaceSummary } from './game-rules.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const ms = value => Number.isFinite(value) ? (value / 1000).toFixed(3) : '—';
const color = ['#6be7f2', '#ffae75'];

export function mountArena({ $, t, post, offline, store, read, onRecording }) {
  let mode = 'solo';
  let connection = {};
  let round;
  let frame;
  let audio;
  let muted = read('lens.muted', false);
  let volume = read('lens.volume', .28);
  if (!Number.isFinite(volume) || volume < 0 || volume > 1) volume = .28;
  let history = read('lens.history', []);
  if (!Array.isArray(history)) history = [];
  let bests = read('lens.bests', {});
  if (!bests || typeof bests !== 'object' || Array.isArray(bests)) bests = {};
  const sessionHistory = [];
  const pad = [$('hit-one'), $('hit-two')];
  let pendingPaint = false;
  let paintedRows;
  let resetTimer;
  const configuration = () => matchConfig({ mode, difficulty: $('difficulty').value, seconds: Number($('arena-length').value) });
  const today = () => new Date().toDateString();

  function sound(name) {
    if (!audio || muted || volume <= 0 || audio.state !== 'running') return;
    const notes = {
      select: [300], count: [420], go: [520, 760], perfect: [740, 980],
      great: [630, 820], ok: [510], miss: [235], finish: [390, 520, 660, 880],
    }[name];
    notes?.forEach((frequency, index) => {
      const start = audio.currentTime + index * .075;
      const oscillator = audio.createOscillator();
      oscillator.frequency.value = frequency;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(.035 * volume + .0001, start + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, start + .12);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + .13);
    });
  }

  function unlockAudio() {
    if (!window.AudioContext || muted || volume <= 0) return;
    try {
      audio ??= new AudioContext();
      void audio.resume().catch(() => {});
    } catch { /* Audio support is optional. */ }
  }

  function active() {
    return ['countdown', 'connecting', 'live', 'paused', 'stopping'].includes(round?.phase);
  }

  function elapsed(current = round) {
    if (!current) return 0;
    if (current.phase === 'live') return Math.min(current.match.durationUs,
      current.elapsedUs + Math.round((performance.now() - current.startedAt) * 1000));
    return current.elapsedUs;
  }

  function paintControls() {
    const canStart = !active() && (offline || (connection.status === 'ready' && !connection.busy && !connection.playing));
    $('race-start').disabled = !canStart;
    $('retry').disabled = !canStart;
    $('race-stop').disabled = !['live', 'paused'].includes(round?.phase);
    $('race-pause').disabled = $('race-stop').disabled;
    $('race-pause').textContent = t(round?.phase === 'paused' ? 'resume' : 'pause');
    $('race-replay').disabled = active() || !round?.rows?.length ||
      (!offline && (connection.status !== 'ready' || connection.busy || connection.playing));
    $('race-replay').textContent = t(offline ? 'openEvidence' : 'raceReplay');
    $('difficulty').disabled = active();
    $('arena-length').disabled = active();
    $('arena-exhibit').disabled = active();
    document.querySelectorAll('[data-mode]').forEach(button => {
      button.disabled = active();
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    });
    $('arena-source').textContent = t(offline ? 'simulation' : connection.status === 'ready' ? 'liveQnx' : 'offlineSource');
    $('arena-source').dataset.origin = offline ? 'simulation' : connection.status;
    $('arena-help').textContent = t(mode === 'relay' ? 'relayHelp' : mode === 'training' ? 'trainingHelp' : 'soloHelp') +
      (offline ? ' ' + t('offlineScore') : '');
    $('mute').textContent = t(muted ? 'unmute' : 'mute');
    $('mute').setAttribute('aria-pressed', String(muted));
    $('train-next').hidden = mode !== 'training';
    pad[1].hidden = mode !== 'relay';
    document.querySelector('.player.p2').hidden = mode !== 'relay';
    for (const button of pad) button.disabled = round?.phase !== 'live';
  }

  function locateCue(match, timeUs) {
    let index = Math.max(1, Math.ceil((timeUs - match.windowUs) / match.intervalUs));
    while (round?.used.has(index) && index <= match.cues) index++;
    return { index, ...cueFor(match, index) };
  }

  function paintStatus() {
    const match = round?.match ?? configuration();
    const timeUs = elapsed();
    const end = (match.durationUs / 1e6).toFixed(1);
    $('relay-clock').textContent = (timeUs / 1e6).toFixed(1) + ' / ' + end + ' s';
    $('race-progress').max = match.durationUs;
    $('race-progress').value = timeUs;
    $('score1').textContent = round?.rows.at(-1)?.score1 ?? 0;
    $('score2').textContent = round?.rows.at(-1)?.score2 ?? 0;
    const cue = $('cue');
    const hint = $('relay-message');
    delete cue.dataset.player;
    const current = round;
    if (current?.phase === 'countdown') {
      const count = Math.max(1, Math.ceil((current.countEnd - performance.now()) / 1000));
      if (current.lastCount !== count) { current.lastCount = count; sound('count'); }
      cue.textContent = String(count);
      hint.textContent = t('readyUp');
    } else if (current?.phase === 'live') {
      const target = locateCue(match, timeUs);
      const delta = target.timeUs - timeUs;
      const zone = target.index <= match.cues && Math.abs(delta) <= match.windowUs;
      cue.textContent = timeUs < 650_000 ? 'GO!' : target.index > match.cues ? t('finishLine') : 'P' + target.player;
      cue.dataset.player = String(target.player);
      const recent = current.rows.at(-1);
      const feedback = recent && performance.now() - current.lastFeedback < 620;
      const stats = gameStats(match, current.rows, timeUs);
      hint.textContent = feedback
        ? t(recent.grade) + (recent.miss ? ' · ' + t('deadline') : '') + (stats.combo > 1 ? ' · ×' + stats.combo : '')
        : zone ? t('hitNow') : target.index <= match.cues ? t('nextHandoff') + ' ' + (delta / 1e6).toFixed(1) + ' s' : '';
      pad.forEach((button, i) => button.dataset.window = String(zone && i + 1 === target.player));
    } else {
      cue.textContent = t({ done: 'raceDone', paused: 'paused', connecting: 'connecting', stopping: 'finishing' }[current?.phase] ?? 'raceReady');
      hint.textContent = current?.error ?? current?.warning ?? '';
      pad.forEach(button => button.dataset.window = 'false');
    }
    if (paintedRows !== current?.revision || pendingPaint) {
      paintRows(current?.rows ?? []);
      paintedRows = current?.revision;
      pendingPaint = false;
    }
    paintTrack(match, timeUs);
  }

  function paintRows(rows) {
    const container = $('race-rows');
    container.replaceChildren();
    for (const row of rows.slice(-5).reverse()) {
      const item = document.createElement('article');
      const label = document.createElement('strong');
      label.className = row.player === 1 ? 'b' : 'a';
      label.textContent = ['P' + row.player, t(row.grade), t(row.reason), '+' + row.points].join(' · ');
      const timings = document.createElement('span');
      timings.textContent = [
        row.source, t('inputTime') + ' ' + ms(row.inputUs) + ' ms',
        t('timingOffset') + ' ' + ms(row.offsetUs) + ' ms',
        ...(offline ? [] : [
          t('received') + ' ' + ms(row.receivedUs) + ' ms',
          t('started') + ' ' + ms(row.lowStartUs) + ' ms',
          t('finished') + ' ' + ms(row.doneUs) + ' ms',
          t('hostRoundTrip') + ' ' + (row.hostRttMs?.toFixed(3) ?? '—') + ' ms',
          t('guestIpc') + ' ' + ms(row.ipcUs) + ' ms',
          t(row.miss ? 'yes' : 'no'),
        ]),
      ].join(' · ');
      item.append(label, timings);
      container.append(item);
    }
    if (!rows.length) container.textContent = t('noHits');
  }

  function paintTrack(match, timeUs) {
    const canvas = $('stadium');
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const progress = timeUs / match.durationUs;
    const reduced = document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = locateCue(match, timeUs);
    const phase = reduced || round?.phase !== 'live' ? 0 : timeUs / 70_000;
    const unit = Math.min(1.65, Math.max(.95, w / 630));
    const y = h * .77;
    const gate = ctx.createLinearGradient(w * .56, y - 74, w * .56, y + 32);
    gate.addColorStop(0, '#5aeeef04');
    gate.addColorStop(1, '#5aeeef37');
    ctx.fillStyle = gate;
    ctx.fillRect(w * .48, y - 74, w * .14, 108);
    ctx.strokeStyle = '#6be7f257';
    ctx.strokeRect(w * .48, y - 74, w * .14, 108);
    if (round?.ghost && round.ghost.some(row => Math.abs(timeUs - row.timeUs) <= 110_000)) {
      runner(ctx, w * .59, y - 2, unit, phase, '#deecff82', true);
    }
    const x = w * (.18 + .58 * progress);
    runner(ctx, x, y + 6, unit, phase, color[0], target.player === 1);
    if (match.mode === 'relay') runner(ctx, Math.min(x + w * .13, w * .9), y - 19, unit * .94, phase + 1.7, color[1], target.player === 2);
    const hit = round?.rows.at(-1);
    const age = performance.now() - (round?.lastFeedback ?? 0);
    if (!reduced && age >= 0 && age < 450 && hit && hit.grade !== 'miss') {
      ctx.globalAlpha = (1 - age / 450) * .7;
      ctx.fillStyle = color[hit.player - 1];
      for (let i = 0; i < 8; i++) {
        const radius = 13 + age / 12;
        ctx.fillRect(x + Math.cos(i * .8) * radius, y - 40 + Math.sin(i * .8) * radius, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  function tick(current) {
    if (round !== current) return;
    if (current.phase === 'live' && elapsed(current) >= current.match.durationUs) {
      void finish(true);
      return;
    }
    paintStatus();
    if (['live', 'countdown', 'connecting'].includes(current.phase))
      frame = setTimeout(() => tick(current), 40);
  }

  function choose(nextMode) {
    if (active()) return;
    clearTimeout(resetTimer);
    mode = nextMode;
    round = undefined;
    paintedRows = undefined;
    $('game-result').hidden = true;
    $('game-technical').hidden = true;
    pendingPaint = true;
    paintControls();
    paintStatus();
    paintHistory();
    sound('select');
  }

  async function start(ghost = null) {
    if ($('race-start').disabled) return;
    clearTimeout(resetTimer);
    unlockAudio();
    const current = {
      phase: 'countdown', match: configuration(),
      countEnd: performance.now() + 3000, used: new Set(), elapsedUs: 0, rows: [],
      events: [], queue: Promise.resolve(), revision: 0, lastAt: [null, null], ghost,
    };
    round = current;
    $('game-result').hidden = true;
    $('game-technical').hidden = true;
    paintedRows = undefined;
    paintControls();
    tick(current);
    await wait(3000);
    if (round !== current || current.phase !== 'countdown') return;
    current.phase = 'connecting';
    try {
      if (!offline) {
        const reply = await post('api/game/start', { match: current.match });
        current.matchId = reply.matchId;
        store('lens.activeMatch', current.matchId);
      }
      current.phase = 'live';
      current.startedAt = performance.now();
      sound('go');
      if ($('relay').hidden) pause();
    } catch (error) {
      current.phase = 'error';
      current.error = error.message;
    }
    paintControls();
    paintStatus();
  }

  function pause() {
    if (round?.phase === 'live') {
      round.elapsedUs = elapsed();
      round.phase = 'paused';
      round.pauseStart = performance.now();
      clearTimeout(frame);
    } else if (round?.phase === 'paused') {
      if (performance.now() - round.pauseStart > 60_000) { void finish(false); return; }
      round.startedAt = performance.now();
      round.phase = 'live';
      tick(round);
    }
    paintControls();
    paintStatus();
  }

  function input(player, source) {
    const current = round;
    if (current?.phase !== 'live' || ![1, 2].includes(player) || (player === 2 && mode !== 'relay')) return;
    const timeUs = elapsed();
    if (timeUs === current.match.durationUs || (current.lastAt[player - 1] != null &&
        timeUs - current.lastAt[player - 1] < 95_000) || current.events.length >= 512) return;
    current.lastAt[player - 1] = timeUs;
    const event = { inputId: 'hit-' + current.events.length, source, timeUs, player };
    current.events.push(event);
    current.queue = current.queue.then(async () => {
      if (current.error) return;
      const browserSentMs = performance.now();
      const row = offline ? simulatedHit(current, event)
        : await post('api/game/hit', { ...event, matchId: current.matchId });
      current.rows.push({ ...row, browserRequestMs: performance.now() - browserSentMs });
      if (row.grade !== 'miss') current.used.add(row.cue);
      current.revision++;
      current.lastFeedback = performance.now();
      sound(row.grade);
      paintStatus();
    }).catch(error => {
      current.error = error.message;
      if (current.phase === 'live') void finish(false);
    });
  }

  async function finish(completed) {
    const current = round;
    if (!['live', 'paused'].includes(current?.phase)) return;
    current.elapsedUs = completed ? current.match.durationUs : elapsed(current);
    current.phase = 'stopping';
    clearTimeout(frame);
    paintControls();
    paintStatus();
    try {
      await current.queue;
      if (!offline) {
        const reply = await post('api/game/stop', { matchId: current.matchId });
        current.rows = reply.rows;
        current.events = reply.events;
        current.warning = reply.warning;
        store('lens.activeMatch', null);
      }
      current.complete = completed && !current.error;
      if (current.complete && mode !== 'training') saveResult(current);
    } catch (error) {
      current.error = error.message;
    }
    current.phase = 'done';
    current.revision++;
    if (current.complete) sound('finish');
    paintControls();
    paintStatus();
    paintResult();
    if ($('arena-exhibit').checked) resetTimer = setTimeout(() => { if (round === current) choose(mode); }, 12_000);
  }

  function ranking(entries, match) {
    return entries.filter(entry => entry && entry.mode === match.mode && entry.difficulty === match.difficulty && entry.seconds === match.seconds &&
      entry.origin === (offline ? 'simulation' : 'qnx')).sort((a, b) => b.score - a.score);
  }

  function bestKey(match) { return [offline ? 'simulation' : 'qnx', match.mode, match.difficulty, match.seconds].join('/'); }
  function personal(match) { return bests[bestKey(match)] ?? ranking(history, match)[0]; }

  function saveResult(current) {
    const stats = gameStats(current.match, current.rows, current.elapsedUs);
    current.previousBest = personal(current.match);
    const entry = { mode, difficulty: current.match.difficulty, seconds: current.match.seconds, day: today(), origin: offline ? 'simulation' : 'qnx',
      score: stats.score, rank: stats.rank, stats, badges: achievements(stats, mode),
      ghost: current.rows.filter(row => row.grade !== 'miss').map(row => ({ player: row.player, timeUs: row.inputUs })) };
    if (!current.previousBest || entry.score >= current.previousBest.score) {
      bests[bestKey(current.match)] = entry;
      store('lens.bests', bests);
    }
    history = [entry, ...history].slice(0, 24);
    store('lens.history', history);
    sessionHistory.unshift(entry);
    if (sessionHistory.length > 24) sessionHistory.pop();
  }

  function paintResult() {
    if (round?.phase !== 'done') return;
    const current = round;
    const stats = gameStats(current.match, current.rows, current.elapsedUs);
    const technical = technicalRaceSummary(current.rows);
    $('game-technical').hidden = offline || !technical.inputs;
    $('technical-values').replaceChildren();
    for (const [key, metric] of Object.entries({ technicalInputs: technical.inputs, technicalOffset: ms(technical.meanOffsetUs),
      technicalIpc: ms(technical.ipcP95Us), technicalWake: ms(technical.wakeP95Us), technicalMax: ms(technical.elapsedMaxUs),
      misses: technical.misses + ' / ' + technical.outcomes })) {
      const term = document.createElement('dt'), value = document.createElement('dd');
      term.textContent = t(key); value.textContent = metric; $('technical-values').append(term, value);
    }
    $('game-result').hidden = false;
    $('game-rank').textContent = current.complete ? stats.rank : '—';
    $('result-note').textContent = current.error ?? (current.complete ? t('rankExplained') : t('endedEarly'));
    $('game-stats').replaceChildren();
    const scores = current.rows.at(-1);
    const best = personal(current.match);
    const sessionBest = ranking(sessionHistory, current.match)[0];
    const players = mode === 'relay' ? {
      player1: scores?.score1 ?? 0, player2: scores?.score2 ?? 0,
      teamWork: stats.playerSuccess.every(n => n > 0) ? t('bothPlayers') : t('practiceBoth'),
    } : {};
    const details = {
      totalScore: stats.score, bestCombo: stats.longest, accuracy: stats.rate + '%',
      handoffs: stats.success + ' / ' + stats.attempted, bonus: '+' + stats.bonus,
      ...players, ...(!offline ? { misses: stats.misses } : {}),
      personalBest: best?.score ?? '—', sessionBest: sessionBest?.score ?? '—',
    };
    for (const [label, value] of Object.entries(details)) {
      const group = document.createElement('div');
      const name = document.createElement('dt');
      const number = document.createElement('dd');
      name.textContent = t(label);
      number.textContent = value;
      group.append(name, number);
      $('game-stats').append(group);
    }
    const next = stats.longest < 5 ? t('comboGoal') : stats.perfect < stats.attempted ? t('perfectGoal') : t('expertGoal');
    const medals = current.complete ? achievements(stats, mode).filter(badge => badge !== 'FIRST RUN') : [];
    $('game-goal').textContent = (medals.length ? medals.join(' · ') + ' — ' : '') + next;
    $('ghost-play').hidden = !canGhost(current, best);
    paintHistory();
  }

  function paintHistory() {
    const container = $('game-history');
    container.replaceChildren();
    for (const record of ranking(history.filter(entry => entry?.day === today()), configuration()).slice(0, 6)) {
      const item = document.createElement('li');
      item.textContent = [t(record.mode === 'relay' ? 'relayMode' : record.mode), t(record.difficulty),
        record.rank, record.score, t(record.origin === 'qnx' ? 'liveQnx' : 'simulation')].join(' · ');
      container.append(item);
    }
  }

  function canGhost(current, best) { return current.complete && best?.ghost?.length > 0; }

  document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => choose(button.dataset.mode)));
  $('difficulty').addEventListener('change', () => choose(mode));
  $('arena-length').addEventListener('change', () => choose(mode));
  $('race-start').addEventListener('click', () => void start());
  $('retry').addEventListener('click', () => void start());
  $('race-pause').addEventListener('click', pause);
  $('race-stop').addEventListener('click', () => void finish(false));
  $('train-next').addEventListener('click', () => choose('solo'));
  $('ghost-play').addEventListener('click', () => void start(personal(round.match)?.ghost ?? null));
  $('race-replay').addEventListener('click', () => onRecording(round.events, round.match));
  $('reset-session').addEventListener('click', () => { sessionHistory.length = 0; paintResult(); });
  $('volume').value = Math.round(volume * 100);
  $('volume').addEventListener('input', () => { volume = Number($('volume').value) / 100; store('lens.volume', volume); });
  $('mute').addEventListener('click', () => { muted = !muted; store('lens.muted', muted); paintControls(); });
  pad.forEach((button, index) => button.addEventListener('click', () => input(index + 1, 'touch')));
  document.addEventListener('keydown', event => {
    if (event.repeat || $('relay').hidden || event.altKey || event.ctrlKey || event.metaKey) return;
    const player = { KeyA: 1, KeyL: 2 }[event.code] ?? { a: 1, l: 2 }[event.key.toLowerCase()];
    if (player && round?.phase === 'live') {
      event.preventDefault();
      input(player, 'keyboard');
    }
  });
  window.addEventListener('resize', paintStatus);
  if (!offline) {
    const orphan = read('lens.activeMatch', null);
    if (typeof orphan === 'string') void post('api/game/stop', { matchId: orphan })
      .then(reply => onRecording(reply.events, reply.match, false)).catch(() => {}).finally(() => store('lens.activeMatch', null));
  }
  return {
    update(next) { connection = next; paintControls(); },
    render() { pendingPaint = true; paintControls(); paintStatus(); paintResult(); paintHistory(); },
    hide() {
      if (round?.phase === 'live') pause();
      else if (round?.phase === 'countdown') {
        clearTimeout(frame);
        round = undefined;
        paintControls();
      }
    },
    input,
  };
}

function simulatedHit(current, event) {
  const hit = judgeInput(current.match, event, current.used);
  const last = current.rows.at(-1);
  return { ...event, ...hit, inputUs: event.timeUs,
    score1: (last?.score1 ?? 0) + (event.player === 1 ? hit.points : 0),
    score2: (last?.score2 ?? 0) + (event.player === 2 ? hit.points : 0),
  };
}

function runner(ctx, x, y, scale, phase, tint, baton) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#071220aa';
  ctx.beginPath();
  ctx.ellipse(-1, 2, 16, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  const stride = Math.sin(phase);
  const bounce = Math.abs(stride) * -2;
  ctx.translate(0, bounce);
  const limb = (points, stroke, width) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([a, b], index) => index ? ctx.lineTo(a, b) : ctx.moveTo(a, b));
    ctx.stroke();
  };
  limb([[-1, -30], [4 - stride * 10, -18], [-8 - stride * 9, -4]], '#4c6382', 6);
  limb([[8, -49], [9 + stride * 10, -40], [15 + stride * 11, -48]], '#547997', 4);
  limb([[1, -31], [4 + stride * 10, -19], [8 + stride * 14, -5]], tint, 6);
  limb([[-2, -31], [6, -47], [9, -53]], tint, 10);
  limb([[4, -48], [2 - stride * 9, -38], [12 - stride * 10, -43]], '#f1f9ff', 4);
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.ellipse(11, -59, 7, 8, .4, 0, 2 * Math.PI);
  ctx.fill();
  limb([[11, -60], [16, -58]], '#10283c', 2);
  if (baton) limb([[12 - stride * 10, -48], [20 - stride * 10, -39]], '#fff0a4', 3);
  ctx.restore();
}
