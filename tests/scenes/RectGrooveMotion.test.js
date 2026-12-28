import { describe, expect, it } from 'vitest';
import { RECT_GROOVE as groove } from '../../scripts/config.js';
import { RectGrooveMotion, buildLattice } from '../../scripts/scenes/RectGrooveMotion.js';
import { FakeAudio } from '../../tools/scenebench/signals.js';

const quiet = { onBeat: false, strength: 0, location: 0, band: 0 };
const constant = level => ({ getAverage: () => level, getRelativeTotal: () => level });

function play(motion, seconds, fps = 60, each = () => {}) {
    const audio = new FakeAudio();
    for (let f = 0; f < Math.round(seconds*fps); f++) {
        audio.step(1/fps);
        motion.advance(audio, audio.getBeat(), 1/fps);
        each(f);
    }
}

// The deepest any two boxes overlap, as the smallest of their overlaps per axis.
function worstOverlap({ centers, halves, count }) {
    let worst = -Infinity;
    for (let i = 0; i < count; i++) for (let j = i+1; j < count; j++) {
        let depth = Infinity;
        for (let a = 0; a < 3; a++) {
            depth = Math.min(depth, halves[3*i+a]+halves[3*j+a] - Math.abs(centers[3*i+a]-centers[3*j+a]));
        }
        worst = Math.max(worst, depth);
    }
    return worst;
}

describe('buildLattice', () => {
    it('gives every place to one line or one anchor, evenly between the axes', () => {
        const { cells, lines, anchors } = buildLattice(groove.size);
        const ids = [...lines.flatMap(line => line.ids), ...anchors];
        expect(new Set(ids).size).toBe(groove.size**3);
        expect(ids).toHaveLength(cells.length);
        const perAxis = [0, 1, 2].map(axis => lines.filter(line => line.axis === axis).length);
        expect(perAxis[0]).toBeGreaterThan(0);
        expect(new Set(perAxis).size).toBe(1);
        for (const { axis, ids: line } of lines) {
            expect(line).toHaveLength(groove.size);
            line.slice(1).forEach((id, i) => expect(cells[id][axis]).toBe(cells[line[i]][axis]+1));
        }
    });
});

describe('RectGrooveMotion', () => {
    it('never lets two boxes touch, from cubes to full bars', () => {
        const motion = new RectGrooveMotion();
        expect(worstOverlap(motion)).toBeLessThan(0);
        let longest = 0;
        play(motion, 12, 60, f => {
            longest = Math.max(longest, ...motion.halves);
            if (f%20 === 0) expect(worstOverlap(motion)).toBeLessThan(0);
        });
        expect(2*longest).toBeGreaterThan(2);   // it did stretch across several places
    });

    it('stands still in silence, and comes back to the same rest after music', () => {
        const motion = new RectGrooveMotion();
        const rest = motion.halves.slice(), places = motion.centers.slice();
        for (let f = 0; f < 120; f++) motion.advance(constant(0), quiet, 1/60);
        expect(motion.halves).toEqual(rest);
        expect(motion.centers).toEqual(places);
        expect(motion.yaw).toBe(0);
        play(motion, 6);
        expect(motion.centers).not.toEqual(places);
        for (let f = 0; f < 1200; f++) motion.advance(constant(0), quiet, 1/60);
        motion.halves.forEach((half, i) => expect(half).toBeCloseTo(rest[i], 3));
        motion.centers.forEach((center, i) => expect(center).toBeCloseTo(places[i], 3));
        const yaw = motion.yaw;
        motion.advance(constant(0), quiet, 1/60);
        expect(motion.yaw).toBeCloseTo(yaw, 5);
    });

    it('carries a beat from the middle outward', () => {
        const motion = new RectGrooveMotion();
        const { cells } = motion.lattice;
        const middle = cells.findIndex(cell => cell.every(n => n === 0)), corner = cells.length-1;
        const peak = [0, 0], when = [0, 0];
        for (let f = 0; f < 90; f++) {
            motion.advance(constant(0), f ? quiet : { ...quiet, onBeat: true, strength: 1 }, 1/60);
            [middle, corner].forEach((id, i) => {
                if (motion.glow[id] > peak[i]) { peak[i] = motion.glow[id]; when[i] = f/60; }
            });
        }
        expect(peak[1]).toBeGreaterThan(.5);
        const delay = Math.hypot(...cells[corner])*groove.history.secondsPerCell;
        expect(when[1]-when[0]).toBeCloseTo(delay, 1);
        expect(delay*groove.history.rate).toBeLessThan(groove.history.samples-2);
    });

    it('pulls hardest on the axis of the onset', () => {
        for (const [location, axis] of [[.1, 0], [.5, 1], [1, 2]]) {
            const motion = new RectGrooveMotion();
            // Long enough for the level to stop counting as news.
            for (let f = 0; f < 900; f++) motion.advance(constant(.6), quiet, 1/60);
            motion.advance(constant(.6), { ...quiet, onBeat: true, strength: 1, location }, 1/60);
            const stretch = [0, 1, 2].map(a => motion.now[6+a]);
            expect(stretch.indexOf(Math.max(...stretch))).toBe(axis);
        }
    });

    it('swings to the next corner when the music changes, and stops there', () => {
        const motion = new RectGrooveMotion();
        const step = level => motion.advance(constant(level), quiet, 1/60);
        for (let f = 0; f < 600; f++) step(.2);
        expect(motion.corner).toBe(0);
        for (let f = 0; f < 240; f++) step(.9);
        expect(Math.abs(motion.corner)).toBeCloseTo(Math.PI/2);
    });

    it('moves much the same at any frame rate', () => {
        const [slow, fast] = [30, 120].map(fps => {
            const motion = new RectGrooveMotion();
            play(motion, 5.1, fps);     // between beats
            return motion;
        });
        let sum = 0;
        slow.halves.forEach((half, i) => { sum += Math.abs(half-fast.halves[i]); });
        expect(sum/slow.halves.length).toBeLessThan(.03);
    });
});
