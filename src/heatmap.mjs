import { preset, simulatePair } from './model.mjs';
import { summary } from './metrics.mjs';

export const HEAT_LOAD = [0,4000,8000,12000];
export const HEAT_DEADLINE = [4000,8000,10000,15000];
export const HEAT_DESIGN = Object.freeze({periodUs:20000,count:24,seed:42});
export function heatmapCell(loadUs, deadlineUs) {
  if (!HEAT_LOAD.includes(loadUs) || !HEAT_DEADLINE.includes(deadlineUs)) throw new RangeError('Cell is outside the bounded grid.');
  const pair = simulatePair({...preset('inversion'), ...HEAT_DESIGN, loadUs, deadlineUs});
  return {loadUs,deadlineUs,source:'educational-simulation',a:summary(pair.a),b:summary(pair.b), pair};
}
export function simulateHeatmap() {
  const cells=new Map();
  for (const deadline of HEAT_DEADLINE) for (const load of HEAT_LOAD) {
    cells.set(deadline+':'+load,heatmapCell(load,deadline));
  }
  return cells;
}

