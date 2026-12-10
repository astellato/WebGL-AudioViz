import { describe, it, expect } from 'vitest';
import { WitnessFlight } from '../../scripts/scenes/WitnessFlight.js';

const CELL = [7, 5.1, 7];
const STEP = 0.02;

function seeded(seed) {
  return () => (seed = (seed*16807)%2147483647)/2147483647;
}
const make = (options = {}) => new WitnessFlight({ cell: CELL, climbChance: 0.3, random: seeded(7), ...options });

describe('WitnessFlight', () => {
  it('flies on forever in the same direction until told to turn', () => {
    const flight = make();
    for (let i = 0; i < 5000; i++) flight.advance(STEP, 1/60);
    expect(flight.from).toBe('north');
    expect(flight.forward.toArray()).toEqual([0, 0, -1]);
    expect(Math.abs(flight.position.z)).toBeLessThanOrEqual(3.5);
  });

  it('turns at random, never straight on or back', () => {
    const picked = new Set();
    const flight = make();
    for (let i = 0; i < 200; i++) {
      flight.pending = null;
      flight.turn();
      picked.add(flight.pending);
    }
    expect([...picked].sort()).toEqual(['down', 'east', 'up', 'west']);
  });

  it('ignores a second request while one is pending', () => {
    const flight = make();
    flight.turn();
    const first = flight.pending;
    for (let i = 0; i < 20; i++) flight.turn();
    expect(flight.pending).toBe(first);
  });

  it('levels out again after climbing to the next storey', () => {
    const flight = make({ climbChance: 1 });
    flight.turn();
    const name = flight.pending;
    expect(['up', 'down']).toContain(name);
    const visited = [];
    for (let i = 0; i < 3000; i++) {
      flight.advance(STEP, 1/60);
      if (visited.at(-1) !== flight.to) visited.push(flight.to);
    }
    expect(visited.slice(0, 2)).toEqual(['north', name]);
    expect(['north', 'south', 'east', 'west']).toContain(visited[2]);
    expect(flight.up.y).toBeGreaterThan(0.99);
  });

  it('moves and looks round smoothly through hundreds of turns', () => {
    const flight = make({ climbChance: 0.4 });
    const half = CELL.map((size) => size/2);
    flight.advance(STEP, 1/60);
    let position = flight.position.clone(), forward = flight.forward.clone(), up = flight.up.clone();
    let turns = 0;
    for (let i = 0; i < 100000; i++) {
      if (i%300 === 0) { flight.turn(); turns++; }
      flight.advance(STEP, 1/60);
      // A whole cell away is the very same place.
      const gap = flight.position.clone().sub(position);
      gap.set(...gap.toArray().map((d, axis) => d-CELL[axis]*Math.round(d/CELL[axis])));
      expect(gap.length()).toBeLessThan(STEP*1.6);
      expect(flight.forward.angleTo(forward)).toBeLessThan(0.03);
      expect(flight.up.angleTo(up)).toBeLessThan(0.15);
      expect(Math.abs(flight.up.dot(flight.forward))).toBeLessThan(1e-6);
      // Clear of the pillars, which stand on the vertical edges of the cell.
      const aside = Math.hypot(half[0]-Math.abs(flight.position.x), half[2]-Math.abs(flight.position.z));
      expect(aside).toBeGreaterThan(3.4);
      position = flight.position.clone();
      forward = flight.forward.clone();
      up = flight.up.clone();
    }
    expect(turns).toBeGreaterThan(300);
  }, 30000);
});
