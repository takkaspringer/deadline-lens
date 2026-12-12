const modes = ['legacy', 'solo', 'relay', 'training'];
const difficulties = ['easy', 'standard', 'expert'];
const windows = [500_000, 400_000, 260_000];
const courses = [
  [36_000_000, 3_000_000, 11], [24_000_000, 2_500_000, 9],
  [36_000_000, 3_000_000, 11], [18_000_000, 2_500_000, 6],
];

export function matchConfig(value = {}) {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new TypeError('Invalid match configuration.');
  const { mode = 'legacy', difficulty = 'standard', seconds = null } = value;
  const modeId = modes.indexOf(mode);
  const difficultyId = difficulties.indexOf(difficulty);
  if (modeId === -1 || difficultyId === -1 || (modeId === 0 && (difficultyId !== 1 || seconds !== null)) ||
      ![null, 30, 60].includes(seconds))
    throw new RangeError('Invalid mode or difficulty.');
  const [defaultDuration, intervalUs, defaultCues] = courses[modeId];
  const durationUs = seconds === null ? defaultDuration : seconds * 1_000_000;
  const cues = seconds === null ? defaultCues : Math.floor((durationUs - 1) / intervalUs);
  return { mode, difficulty, modeId, difficultyId, durationUs, intervalUs, cues, windowUs: windows[difficultyId],
    ...(seconds === null ? {} : { seconds }) };
}

export function cueFor(match, number) {
  const player = ['solo', 'training'].includes(match.mode) ? 1 : (number - 1) % 2 + 1;
  return { player, timeUs: match.intervalUs * number };
}

export function technicalRaceSummary(rows) {
  const p95 = field => {
    const ordered = rows.map(row => row[field]).filter(value => Number.isFinite(value) && value >= 0).sort((a,b) => a-b);
    return ordered.length ? ordered[Math.ceil(ordered.length * .95) - 1] : null;
  };
  const elapsed = rows.filter(row => Number.isFinite(row.doneUs) && Number.isFinite(row.releaseUs)).map(row => row.doneUs - row.releaseUs);
  const misses = rows.filter(row => [0, 1].includes(row.miss));
  const timing = rows.filter(row => Number.isFinite(row.offsetUs) && row.cue > 0);
  return { inputs: rows.length, timingInputs: timing.length, misses: misses.filter(row => row.miss).length, outcomes: misses.length,
    ipcP95Us: p95('ipcUs'), wakeP95Us: p95('wakeDelayUs'), elapsedMaxUs: elapsed.length ? Math.max(...elapsed) : null,
    meanOffsetUs: timing.length ? timing.reduce((total, row) => total + Math.abs(row.offsetUs), 0) / timing.length : null };
}

export function judgeInput(match, event, used, missed = false) {
  const cue = Math.round(event.timeUs / match.intervalUs);
  const target = cueFor(match, cue);
  const offsetUs = event.timeUs - target.timeUs;
  const fail = reason => ({ cue, offsetUs, grade: 'miss', points: 0, reason });
  if (cue < 1 || cue > match.cues || Math.abs(offsetUs) > match.windowUs) return fail('window');
  if (event.player !== target.player) return fail('turn');
  if (used.has(cue)) return fail('duplicate');
  used.add(cue);
  const factor = Math.abs(offsetUs) / match.windowUs;
  const grade = factor <= 0.3 ? 'perfect' : factor <= 0.65 ? 'great' : 'ok';
  const base = match.mode === 'legacy' ? 100 : { perfect: 100, great: 75, ok: 50 }[grade];
  return { cue, offsetUs, grade, points: missed ? Math.floor(base / 2) : base, reason: missed ? 'deadline' : 'pass' };
}

export function gameStats(match, rows, completedUs = match.durationUs) {
  const successful = new Map(rows.filter(row => row.grade && row.grade !== 'miss').map(row => [row.cue, row]));
  const attempted = Math.min(match.cues, Math.max(0, Math.floor((completedUs + match.windowUs) / match.intervalUs)));
  let combo = 0;
  let longest = 0;
  let perfect = 0;
  let skillPoints = 0;
  const playerSuccess = [0, 0];
  for (let cue = 1; cue <= attempted; cue++) {
    const hit = successful.get(cue);
    if (!hit) { combo = 0; continue; }
    longest = Math.max(longest, ++combo);
    if (hit.grade === 'perfect') perfect++;
    playerSuccess[hit.player - 1]++;
    skillPoints += { perfect: 100, great: 75, ok: 50 }[hit.grade];
  }
  const success = playerSuccess[0] + playerSuccess[1];
  const timingQuality = attempted ? skillPoints / (attempted * 100) : 0;
  const rank = timingQuality >= .96 ? 'SS' : timingQuality >= .84 ? 'S' : timingQuality >= .67 ? 'A' : timingQuality >= .4 ? 'B' : 'C';
  const bonus = longest >= 3 ? longest * 10 : 0;
  const score = rows.reduce((sum, row) => sum + row.points, 0) + bonus;
  return { success, attempted, combo, longest, perfect, playerSuccess, rank, bonus, score,
    rate: attempted ? Math.round(100 * success / attempted) : 0,
    misses: rows.filter(row => row.miss).length };
}

export function achievements(stats, mode) {
  return ['FIRST RUN',
    ...(stats.perfect ? ['FIRST PERFECT'] : []),
    ...(stats.longest >= 5 ? ['COMBO MASTER'] : []),
    ...(mode === 'relay' && stats.success === 11 ? ['PERFECT RELAY'] : []),
    ...(mode === 'relay' && stats.playerSuccess.every(count => count >= 2) ? ['TEAMWORK'] : []),
  ];
}
