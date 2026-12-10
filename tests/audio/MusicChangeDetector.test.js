import { describe, it, expect } from 'vitest';
import { MusicChangeDetector } from '../../scripts/audio/MusicChangeDetector.js';

const FRAME = 1/60;
const make = () => new MusicChangeDetector({
  bands: 6, fastSeconds: 0.9, slowSeconds: 7, threshold: 0.16, cooldownSeconds: 5,
});

function play(detector, seconds, level) {
  let changes = 0;
  for (let i = 0; i < seconds/FRAME; i++) {
    if (detector.update({ getAverage: (band) => level(i*FRAME, band) }, FRAME)) changes++;
  }
  return changes;
}

describe('MusicChangeDetector', () => {
  it('ignores the opening bars and a steady four on the floor', () => {
    const kick = (t) => 0.2+0.8*Math.exp(-8*(t%0.5));
    expect(play(make(), 60, kick)).toBe(0);
  });

  it('notices a drop and a breakdown, once each', () => {
    const detector = make();
    play(detector, 15, () => 0.2);
    expect(play(detector, 15, () => 0.8)).toBe(1);
    expect(play(detector, 15, () => 0.2)).toBe(1);
  });

  it('notices energy moving between bands at the same loudness', () => {
    const detector = make();
    play(detector, 15, (t, band) => (band < 3 ? 0.8 : 0.1));
    expect(play(detector, 15, (t, band) => (band < 3 ? 0.1 : 0.8))).toBe(1);
  });
});
