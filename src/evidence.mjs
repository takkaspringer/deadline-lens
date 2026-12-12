import { compareRuns, summary } from './metrics.mjs';
import { diagnose, diagnosePair } from './doctor.mjs';

export function analysisFor({a,b}) {
  return { quantileMethod:'nearest-rank', p99SmallSample:'For n<100, p99 is the largest observed value.',
    a:{ metrics:summary(a),diagnosis:diagnose(a) },
    b:b ? { metrics:summary(b),diagnosis:diagnose(b) } : null,
    comparison:b ? compareRuns(a,b,'ab') : null, crossDiagnosis:b ? diagnosePair(a,b) : [] };
}

