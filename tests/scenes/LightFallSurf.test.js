import { describe, it, expect } from 'vitest';
import { createSurf, stepSurf, arcPosition, SURF_DEFAULTS } from '../../scripts/scenes/LightFallSurf.js';

describe('arcPosition', () => {
  it('sits at the bottom of the bowl at the centre and climbs symmetrically', () => {
    const out = { x: 0, y: 0 };
    expect(arcPosition(0, 4.5, out)).toEqual({ x: 0, y: 0 });
    const right = { ...arcPosition(3, 4.5, out) };
    const left = { ...arcPosition(-3, 4.5, out) };
    expect(right.x).toBeCloseTo(-left.x);
    expect(right.y).toBeCloseTo(left.y);
    expect(right.y).toBeGreaterThan(0.5);
  });

  it('stays on the circle of the given radius', () => {
    const out = { x: 0, y: 0 };
    for (const arc of [-4, -1, 0.5, 2, 4.4]) {
      arcPosition(arc, 4.5, out);
      expect(Math.hypot(out.x, out.y - 4.5)).toBeCloseTo(4.5);
    }
  });
});

const quiet = { energy: 0, onBeat: false, strength: 0 };
const DT = 1 / 60;
const run = (surf, seconds, input = quiet, each) => {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    stepSurf(surf, typeof input === 'function' ? input(i) : input, DT);
    if (each) each(surf, i);
  }
  return surf;
};

describe('stepSurf carve', () => {
  it('swings side to side through the centre, climbing high up the curve', () => {
    const surf = createSurf({}, () => 0.5);
    let min = 0, max = 0, crossings = 0, prev = surf.x, maxTheta = 0;
    run(surf, 40, quiet, (s) => {
      min = Math.min(min, s.x);
      max = Math.max(max, s.x);
      maxTheta = Math.max(maxTheta, Math.abs(s.arc / s.o.radius));
      if (Math.sign(s.x) !== Math.sign(prev) && prev !== 0) crossings++;
      prev = s.x;
    });
    expect(max).toBeGreaterThan(3);
    expect(min).toBeLessThan(-3);
    expect(crossings).toBeGreaterThanOrEqual(6);
    // well up the wall, but never over the top of the bowl
    expect(maxTheta * 180 / Math.PI).toBeGreaterThan(65);
    expect(maxTheta * 180 / Math.PI).toBeLessThan(85);
  });

  it('is smooth: acceleration never jumps between frames, even through beats', () => {
    const surf = createSurf({}, () => 0.5);
    const xs = [], ys = [];
    let worst = 0;
    run(surf, 30, (i) => ({ energy: i % 300 < 150 ? 0.9 : 0.1, onBeat: i % 25 === 0, strength: 1 }), (s) => {
      xs.push(s.x); ys.push(s.y);
      const n = xs.length;
      if (n < 4) return;
      for (const h of [xs, ys]) {
        // change in acceleration across one frame, units/s^2
        const da = Math.abs(h[n - 1] - 3 * h[n - 2] + 3 * h[n - 3] - h[n - 4]) / DT ** 2;
        worst = Math.max(worst, da);
      }
    });
    // what remains is a beat's swell building (~2.7); a level step fed straight
    // into the height, or an instant turn, shows up as ~90 here
    expect(worst).toBeLessThan(4);
  });

  it('banks into the turn within the roll limit', () => {
    const surf = createSurf({}, () => 0.5);
    let maxRoll = 0;
    run(surf, 20, quiet, (s) => { maxRoll = Math.max(maxRoll, Math.abs(s.roll)); });
    expect(maxRoll).toBeGreaterThan(0.02);
    expect(maxRoll).toBeLessThanOrEqual(SURF_DEFAULTS.maxBank);
  });
});

describe('stepSurf eyes', () => {
  it('lead toward the direction of travel', () => {
    const surf = createSurf({}, () => 0.5);
    let checked = 0, prevX = surf.x;
    run(surf, 30, quiet, (s, i) => {
      // crossing the centre: full speed, so the eyes should be out in front
      if (i > 300 && Math.sign(s.x) !== Math.sign(prevX)) {
        checked++;
        expect(Math.sign(s.lookX)).toBe(Math.sign(s.arcV));
        expect(Math.abs(s.lookX)).toBeGreaterThan(1);
      }
      prevX = s.x;
    });
    expect(checked).toBeGreaterThanOrEqual(4);
  });

  it('come back toward the convergence at each edge, a little after the board slows', () => {
    const surf = createSurf({}, () => 0.5);
    let peakLook = 0;
    const atEdge = [];
    let prevV = surf.arcV;
    run(surf, 40, quiet, (s, i) => {
      if (i < 300) return;
      peakLook = Math.max(peakLook, Math.abs(s.lookX));
      if (Math.sign(s.arcV) !== Math.sign(prevV)) atEdge.push(Math.abs(s.lookX));
      prevV = s.arcV;
    });
    expect(atEdge.length).toBeGreaterThanOrEqual(4);
    for (const look of atEdge) {
      // still on its way back (the delay), but most of the way home
      expect(look).toBeLessThan(peakLook * 0.6);
    }
  });

  it('settle on the convergence when the board is still', () => {
    const surf = createSurf({ swing: 0 }, () => 0.5);
    run(surf, 10);
    expect(Math.abs(surf.lookX)).toBeLessThan(0.01);
    expect(Math.abs(surf.lookY)).toBeLessThan(0.01);
  });
});

describe('stepSurf height', () => {
  it('rides higher up the wave with more energy', () => {
    const still = { swing: 0 };
    const low = run(createSurf(still, () => 0.5), 8, { energy: 0.2, onBeat: false, strength: 0 });
    const high = run(createSurf(still, () => 0.5), 8, { energy: 0.9, onBeat: false, strength: 0 });
    expect(high.y).toBeGreaterThan(low.y + 0.5);
  });

  it('floats up slowly on a beat, rolls past rest and settles', () => {
    const surf = createSurf({ swing: 0 }, () => 0.5);
    stepSurf(surf, { energy: 0, onBeat: true, strength: 1 }, DT);
    let peak = 0, tPeak = 0, dip = 0;
    run(surf, 4, quiet, (s, i) => {
      if (s.y > peak) { peak = s.y; tPeak = (i + 1) * DT; }
      dip = Math.min(dip, s.y);
    });
    expect(peak).toBeGreaterThan(0.2);
    // slow: a float, not a pop
    expect(tPeak).toBeGreaterThan(0.4);
    expect(tPeak).toBeLessThan(1);
    // rolls a little past rest on the way down, like water
    expect(dip).toBeLessThan(0);
    expect(dip).toBeGreaterThan(-peak * 0.5);
    expect(Math.abs(surf.y)).toBeLessThan(0.01);
  });

  it('rides higher on a run of strong beats than on a sparse, soft one', () => {
    const ride = (every, strength) => {
      const surf = createSurf({ swing: 0 }, () => 0.5);
      let sum = 0;
      run(surf, 20, (i) => ({ energy: 0, onBeat: i % every === 0, strength }), (s, i) => { if (i > 600) sum += s.y; });
      return sum / (1200 - 601);
    };
    expect(ride(30, 1)).toBeGreaterThan(ride(90, 0.4) * 3);
  });

  it('stays finite on hitches, zero and bad deltas', () => {
    const surf = createSurf();
    for (const dt of [0, 5, -1, NaN, 1 / 60]) {
      stepSurf(surf, { energy: NaN, onBeat: true, strength: 1 }, dt);
      for (const k of ['x', 'y', 'roll', 'lookX', 'lookY']) expect(Number.isFinite(surf[k])).toBe(true);
    }
  });
});
