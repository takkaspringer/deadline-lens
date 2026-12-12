const LEVELS = {
  beginner: { window: 310, perfect: 120, interval: 1800 },
  standard: { window: 245, perfect: 90, interval: 1500 },
  advanced: { window: 165, perfect: 65, interval: 1250 },
};
export const BROWSER_SCORER = 'browser-v1';
export const DIFFICULTIES = Object.keys(LEVELS);
export function exhibitConfig(input) {
  if (!input || ![30, 60].includes(input.seconds) || !['solo', 'relay', 'practice'].includes(input.mode) ||
      !Object.hasOwn(LEVELS, input.level) || !Number.isInteger(input.resultsSeconds) ||
      input.resultsSeconds < 3 || input.resultsSeconds > 30) throw new RangeError('Invalid exhibition setup.');
  return { seconds: input.seconds, mode: input.mode, level: input.level, resultsSeconds: input.resultsSeconds };
}
export function makeGame(input, now) {
  const config = exhibitConfig(input);
  const level = LEVELS[config.level];
  const cues = [];
  for (let time = 1350; time < config.seconds * 1000 - 600; time += level.interval) {
    cues.push({ time, player: config.mode === 'relay' ? 1 + cues.length % 2 : 1, grade: null });
  }
  return { config, cues, start: now + 3000, finish: now + 3000 + config.seconds * 1000,
    phase: 'countdown', score: 0, combo: 0, bestCombo: 0, players: [0, 0], cursor: 0, completedAt: null };
}
export function tickGame(game, now) {
  if (now < game.start) return game.phase;
  if (game.phase === 'countdown') game.phase = 'playing';
  const deadline = LEVELS[game.config.level].window;
  while (game.cursor < game.cues.length && now - game.start > game.cues[game.cursor].time + deadline) {
    if (game.cues[game.cursor].grade === null) {
      game.cues[game.cursor].grade = 'miss';
      game.combo = 0;
    }
    game.cursor++;
  }
  if (game.phase === 'playing' && now >= game.finish) {
    game.phase = 'finish';
    game.completedAt = now;
  }
  return game.phase;
}
export function hitGame(game, now, player) {
  if (tickGame(game, now) !== 'playing') return { grade: 'ignored' };
  const cue = game.cues[game.cursor], level = LEVELS[game.config.level];
  if (!cue || cue.grade !== null || cue.player !== player) return { grade: 'ignored' };
  const error = now - game.start - cue.time;
  if (Math.abs(error) > level.window) return { grade: 'ignored' };
  cue.grade = Math.abs(error) <= level.perfect ? 'perfect' : 'good';
  game.combo++;
  game.bestCombo = Math.max(game.bestCombo, game.combo);
  const points = (cue.grade === 'perfect' ? 100 : 65) + Math.min(game.combo - 1, 10) * 5;
  game.score += points;
  game.players[player - 1] += points;
  return { grade: cue.grade, errorMs: error, points };
}
export function resultFor(game) {
  if (game.phase !== 'finish') throw new TypeError('Complete the game before recording a result.');
  const success = game.cues.filter(cue => ['perfect', 'good'].includes(cue.grade)).length;
  const accuracy = success / Math.max(game.cues.length, 1);
  const rank = accuracy >= .95 ? 'S' : accuracy >= .8 ? 'A' : accuracy >= .6 ? 'B' : accuracy >= .4 ? 'C' : 'D';
  const winner = game.config.mode !== 'relay' ? 1 : game.players[0] === game.players[1] ? 0 : game.players[0] > game.players[1] ? 1 : 2;
  return { score:game.score, scoreMethod:BROWSER_SCORER, rank, success, cues: game.cues.length, bestCombo: game.bestCombo, winner, config: game.config };
}
export const localDay = (date = new Date()) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
export function recordScore(list, result, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(result.score) || result.score < 0) throw new TypeError('Invalid score.');
  const config = exhibitConfig(result.config);
  if (config.mode==='practice') return Array.isArray(list) ? list.slice() : [];
  const previous = Array.isArray(list) ? list.filter(row => row && row.day === day &&
    Number.isInteger(row.player) && row.player > 0 && row.player < 100000000 &&
    Number.isInteger(row.score) && row.score >= 0 && row.score <= 10000 &&
    ['S','A','B','C','D'].includes(row.rank)).slice(-99) : [];
  return [...previous, { day, player: 1 + Math.max(0, ...previous.map(row => row.player)), score: result.score,
    rank: result.rank, scoreMethod:result.scoreMethod ?? BROWSER_SCORER, seconds: config.seconds, level: config.level, mode: config.mode }];
}
export function leaderBoard(list, config, day, scoreMethod = BROWSER_SCORER) {
  return (Array.isArray(list) ? list : []).filter(row => row && row.day === day &&
    (row.scoreMethod ?? BROWSER_SCORER) === scoreMethod && row.seconds === config.seconds && row.level === config.level && row.mode === config.mode &&
    Number.isInteger(row.score) && Number.isInteger(row.player) && ['S','A','B','C','D'].includes(row.rank))
    .sort((a, b) => b.score - a.score || a.player - b.player).slice(0, 10);
}

