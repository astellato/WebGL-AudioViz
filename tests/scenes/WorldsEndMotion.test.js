import { describe, expect, it } from 'vitest';
import { AUDIO_LEVELS, WORLDS_END as end } from '../../scripts/config.js';
import { WorldsEndMotion, buildArms, surfaceHeight, CHANNELS } from '../../scripts/scenes/WorldsEndMotion.js';
import { FakeAudio } from '../../tools/scenebench/signals.js';

const quiet = { onBeat: false, strength: 0, location: 0, band: 0 };
const constant = level => ({ getAverage: () => level, getRelativeTotal: () => level });

function play(motion, seconds, { fps = 60, audio = new FakeAudio(), each = () => {} } = {}) {
    for (let f = 0; f < Math.round(seconds*fps); f++) {
        audio.step?.(1/fps);
        motion.advance(audio, audio.getBeat?.() ?? quiet, 1/fps);
        each(f);
    }
}

describe('buildArms', () => {
    const arms = buildArms();

    it('closes the circle, each arm starting where the last one ends', () => {
        expect(arms[0].columns[0].angle).toBe(0);
        expect(arms.at(-1).columns.at(-1).angle).toBeCloseTo(2*Math.PI);
        arms.slice(1).forEach(({ columns }, i) => {
            const last = arms[i].columns.at(-1);
            expect(columns[0].angle).toBeCloseTo(last.angle);
            expect([columns[0].near, columns[0].far]).toEqual([last.near, last.far]);
        });
    });

    it('fits whole chevrons, and repeats the flow on a ring every arm keeps', () => {
        for (const { cells, period, stride } of end.arms) {
            expect(cells%period).toBe(0);
            expect(period%2).toBe(0);
            expect(end.flow.repeat%stride).toBe(0);
        }
        expect(end.flow.repeat%2).toBe(0);
    });
});

describe('the surface', () => {
    it('starts inside the sphere wherever the folds and the flow put its first ring', () => {
        const { start, growth } = end.surface;
        for (const rings of [0, 1, 1 + end.zigzag.near]) {
            const r = start*Math.exp(growth*rings);
            expect(Math.hypot(r, surfaceHeight(r) - r*growth)).toBeLessThan(1);
        }
    });
});

describe('WorldsEndMotion', () => {
    it('keeps the sphere in the picture, now and then in its middle, and clear of the camera', () => {
        const motion = new WorldsEndMotion();
        let glancing = 0, frames = 0, central = 0, both = 0;
        let nearest = Infinity, across = 0, acrossInGlance = 0, up = 0, close = Infinity, low = Infinity;
        const sides = new Set();
        // Checked once at the end: an expect() on every frame takes seconds.
        play(motion, 300, { each: () => {
            const [x, y, z] = motion.position, [right, top] = motion.frame;
            const off = Math.hypot(right, top);
            frames++;
            glancing += motion.glancing;
            central += off < .25;
            both += motion.glancing && motion.visit > 0;
            nearest = Math.min(nearest, off);
            if (motion.glancing) acrossInGlance = Math.max(acrossInGlance, Math.abs(right));
            else across = Math.max(across, Math.abs(right));
            up = Math.max(up, Math.abs(top));
            close = Math.min(close, Math.hypot(x, y, z));
            low = Math.min(low, y - surfaceHeight(Math.hypot(x, z)));
            sides.add(`${right > 0},${top > 0}`);
        } });
        expect(across).toBeLessThan(.65);
        expect(acrossInGlance).toBeLessThan(1);
        expect(up).toBeLessThan(.65);
        expect(close).toBeGreaterThan(2.5);
        expect(low).toBeGreaterThan(.8);
        expect(both).toBe(0);
        expect(nearest).toBeLessThan(.01);
        expect(central/frames).toBeGreaterThan(.05);
        expect(central/frames).toBeLessThan(.2);
        expect(sides.size).toBe(4);
        expect(glancing).toBeGreaterThan(0);
        expect(glancing/frames).toBeLessThan(.1);
    });

    it('goes all the way round the sphere', () => {
        const motion = new WorldsEndMotion(), seen = new Set();
        play(motion, 150, { each: () => seen.add(Math.floor(motion.yaw/(Math.PI/4))) });
        expect(seen.size).toBe(8);
    });

    it('moves gently: no jump in the camera or the picture, even in a glance', () => {
        const motion = new WorldsEndMotion();
        let { position, frame } = motion, fastest = 0, slide = 0;
        const step = (a, b) => 60*Math.hypot(...a.map((v, i) => v-b[i]));
        play(motion, 300, { each: () => {
            fastest = Math.max(fastest, step(motion.position, position));
            slide = Math.max(slide, step(motion.frame, frame));
            ({ position, frame } = motion);
        } });
        expect(fastest/end.camera.distance).toBeLessThan(.15);      // of the distance, a second
        expect(slide).toBeLessThan(.3);                             // of half the picture, a second
    });

    it('drifts on in silence, slower than in loud music', () => {
        const still = new WorldsEndMotion(), loud = new WorldsEndMotion();
        const start = still.yaw;
        play(still, 5, { audio: constant(0) });
        play(loud, 5, { audio: constant(1) });
        expect(still.yaw).toBeGreaterThan(start);
        expect(loud.yaw).toBeGreaterThan(still.yaw);
        expect(Math.max(...still.history)).toBe(0);
    });

    it('stores the same sound at any frame rate', () => {
        const newest = fps => {
            const motion = new WorldsEndMotion();
            play(motion, 1, { fps, audio: constant(.8) });
            return Array.from(motion.history.slice(motion.head*CHANNELS, motion.head*CHANNELS + AUDIO_LEVELS));
        };
        const slow = newest(30), fast = newest(144);
        slow.forEach((level, i) => expect(level).toBeCloseTo(fast[i], 2));
        expect(slow[0]).toBeCloseTo(.8, 2);
    });

    it('keeps enough history for sound to reach the last ring', () => {
        const { rate, samples, secondsPerRing } = end.history;
        expect((end.rings + 1)*secondsPerRing*rate + 2).toBeLessThan(samples);
    });
});
