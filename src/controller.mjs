export const GESTURE = Object.freeze({
  restSamples: 35, restGyro: 25, gravityMin: .85, gravityMax: 1.15, alpha: .45,
  riseG: .14, riseGyro: 62, releaseG: .075, releaseGyro: 38, restCooldownMs: 620, riseSamples: 2,
});
export class MotionGate {
  constructor() { this.reset(); }
  reset() { this.count = 0; this.gravity = 1; this.filtered = 0; this.filteredGyro = 0;
    this.armed = true; this.last = null; this.lastHit = -Infinity; this.candidates = 0; }
  push(sample) {
    if (!sample || typeof sample.connected !== 'boolean') throw new TypeError('Require controller connection flag.');
    if (!sample.connected) { this.reset(); return { state: 'disconnected', hit: false }; }
    const { tMs, ax, ay, az, gx, gy, gz } = sample;
    if (!Number.isInteger(tMs) || tMs < 0 || (this.last !== null && tMs <= this.last) ||
        ![ax, ay, az].every(x => Number.isFinite(x) && Math.abs(x) <= 16) ||
        ![gx, gy, gz].every(x => Number.isFinite(x) && Math.abs(x) <= 2000)) throw new RangeError('Invalid sensor sample.');
    const c = GESTURE, g = Math.hypot(ax, ay, az), spin = Math.hypot(gx, gy, gz);
    this.last = tMs;
    if (this.count < c.restSamples) {
      if (g < c.gravityMin || g > c.gravityMax || spin > c.restGyro) { this.count = 0; this.gravity = 1; }
      else this.gravity += (g - this.gravity) / ++this.count;
      return { state: this.count >= c.restSamples ? 'ready' : 'calibrating', hit: false };
    }
    this.filtered += c.alpha * (Math.abs(g - this.gravity) - this.filtered);
    this.filteredGyro += c.alpha * (spin - this.filteredGyro);
    if (!this.armed) {
      if (tMs - this.lastHit >= c.restCooldownMs && this.filtered <= c.releaseG && this.filteredGyro <= c.releaseGyro) this.armed = true;
      return { state: this.armed ? 'ready' : 'cooldown', hit: false };
    }
    const near = this.filtered >= c.riseG && this.filteredGyro >= c.riseGyro;
    this.candidates = near ? this.candidates + 1 : 0;
    if (this.candidates < c.riseSamples) return { state: 'ready', hit: false };
    this.armed = false; this.lastHit = tMs; this.candidates = 0;
    return { state: 'ready', hit: true };
  }
}
export function mapInput(record) {
  if (!record || !['keyboard','touch','hid','sensor-simulation'].includes(record.source) ||
      ![1,2].includes(record.player) || !Number.isFinite(record.at) || record.at < 0 ||
      record.clock !== 'host-monotonic') throw new RangeError('Invalid controller event.');
  return { kind:'press', action:record.player === 1 ? 'A' : 'L', source:record.source,
    player:record.player, at:record.at, clock:record.clock };
}

