import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { conditions, inputIdentity, inputs } from '../host/experiment.mjs';
import { achievements, cueFor, gameStats, judgeInput, matchConfig } from '../ui/game-rules.mjs';
import { csv, statistics, validateRecording } from '../ui/measurements.mjs';

const standard = matchConfig({ mode: 'relay' });
const solo = matchConfig({ mode: 'solo' });
const sample = JSON.parse(readFileSync(new URL('../evidence/compare.json', import.meta.url)));

test('course configuration and cue ownership', () => {
  assert.equal(matchConfig().durationUs, 36_000_000);
  assert.equal(matchConfig({ mode: 'training', difficulty: 'easy' }).windowUs, 500_000);
  assert.equal(cueFor(standard, 2).player, 2);
  assert.equal(cueFor(solo, 2).player, 1);
  assert.throws(() => matchConfig({ mode: 'fake' }));
  assert.throws(() => matchConfig({ difficulty: 'expert' }));
});

test('perfect, great, OK and miss boundaries', () => {
  const judgment = offset => judgeInput(standard, { player: 1, timeUs: 3_000_000 + offset }, new Set());
  for (const [offset, grade, points] of [[0, 'perfect', 100], [-120_000, 'perfect', 100], [120_001, 'great', 75],
    [260_000, 'great', 75], [260_001, 'ok', 50], [-400_000, 'ok', 50], [400_001, 'miss', 0]]) {
    assert.equal(judgment(offset).grade, grade);
    assert.equal(judgment(offset).points, points);
  }
});

test('duplicate, wrong player and simultaneous input do not rescore a cue', () => {
  const used = new Set();
  assert.equal(judgeInput(standard, { player: 2, timeUs: 3_000_000 }, used).reason, 'turn');
  assert.equal(judgeInput(standard, { player: 1, timeUs: 3_000_000 }, used).points, 100);
  assert.equal(judgeInput(standard, { player: 1, timeUs: 3_000_100 }, used).reason, 'duplicate');
  assert.equal(judgeInput(standard, { player: 2, timeUs: 6_000_000 }, used).points, 100);
});

function play(match, offsets, systemMiss = false) {
  const used = new Set();
  return offsets.flatMap((offset, i) => {
    if (offset == null) return [];
    const target = cueFor(match, i + 1);
    const event = { ...target, timeUs: target.timeUs + offset };
    return [{ ...event, ...judgeInput(match, event, used, systemMiss), miss: Number(systemMiss) }];
  });
}

test('system misses change points independently from player rank', () => {
  const offsets = Array(solo.cues).fill(0);
  const ideal = gameStats(solo, play(solo, offsets));
  const slower = gameStats(solo, play(solo, offsets, true));
  assert.deepEqual([ideal.rank, ideal.longest, ideal.score], ['SS', 9, 990]);
  assert.deepEqual([slower.rank, slower.longest, slower.score], ['SS', 9, 540]);
  assert(achievements(ideal, solo.mode).includes('COMBO MASTER'));
});

test('beginner, random, and absent input keep the course playable', () => {
  const easy = matchConfig({ mode: 'solo', difficulty: 'easy' });
  const novice = gameStats(easy, play(easy, [80_000, 285_000, null, 70_000, 470_000, -99_000, -251_000, null, 98_000]));
  assert.deepEqual([novice.success, novice.longest], [7, 4]);
  const random = gameStats(easy, play(easy, [-640_000, 780_000, 90_000, null, 858_000, -270_000, 560_000, -300_000, -800_000]));
  assert.ok(random.success < novice.success);
  assert.deepEqual([gameStats(easy, []).rank, gameStats(easy, []).score], ['C', 0]);
});

test('bounded parameters and provenance check replay inputs', () => {
  assert.throws(() => conditions(null));
  assert.throws(() => conditions({ periodUs: 0 }));
  assert.equal(conditions({ count: 240 }).count, 240);
  assert.throws(() => conditions({ count: 241 }));
  assert.throws(() => conditions({ deadlineUs: 4_999 }));
  assert.throws(() => conditions({ loadUs: 20_001 }));
  assert.throws(() => inputs([null], conditions()));
  assert.throws(() => inputs([{ player: 1, timeUs: 5 }, { player: 2, timeUs: 4 }], conditions()));
  assert.throws(() => inputs([{ player: 1, timeUs: 5, inputId: 'x' }, { player: 2, timeUs: 5, inputId: 'x' }], conditions()));
  assert.throws(() => inputIdentity({ inputId: '=bad' }, 'fallback'));
  assert.deepEqual(inputIdentity({ inputId: 'serial-7', source: 'adapter' }, 'fallback'), { inputId: 'serial-7', source: 'adapter' });
});

test('statistics and CSV operate on measured rows', () => {
  assert.equal(validateRecording(sample), sample);
  assert.equal(statistics(sample.runs.fixed, 'ipcUs').p99, 12456);
  assert.equal(statistics(sample.runs.inherit, 'jitterUs').n, 23);
  assert.equal(csv(sample).trimEnd().split('\n').length, 49);
  const text = csv({ ...sample, experiment: { experimentId: '=test,hello' } });
  assert.match(text, /"'=test,hello"/);
  const corrupt = structuredClone(sample);
  corrupt.runs.inherit[0].inputUs++;
  assert.throws(() => validateRecording(corrupt));
});
