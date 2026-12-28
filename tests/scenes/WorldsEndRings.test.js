import { describe, expect, it } from 'vitest';
import { WORLDS_END as end } from '../../scripts/config.js';
import { WorldsEndRings } from '../../scripts/scenes/WorldsEndRings.js';
import { WorldsEndMotion } from '../../scripts/scenes/WorldsEndMotion.js';
import { FakeAudio } from '../../tools/scenebench/signals.js';

const dt = 1/60;
const cell = 2*Math.PI/end.arms.reduce((sum, arm) => sum + arm.cells, 0);
const bands = levels => ({ getAverage: i => levels[i] });
const spectrum = data => ({ getAverage: () => 0, getSpectrum: () => data });
const run = (rings, audio, seconds) => { for (let t = 0; t < seconds; t += dt) rings.advance(audio, 0, dt); };
const furthestAhead = rings => rings.ahead.indexOf(Math.max(...rings.ahead));
const steepest = ({ ahead }) => Math.max(...ahead.slice(1).map((a, i) => Math.abs(a-ahead[i])));

describe('WorldsEndRings', () => {
    it('sends the inner rings ahead for bass and the outer ones for treble', () => {
        for (const make of [
            at => bands([0, 1, 2, 3, 4, 5].map(i => +(i === (at ? 5 : 0)))),
            at => spectrum(Float32Array.from({ length: 1024 }, (_, i) => +(at ? i > 200 : i < 6))),
        ]) {
            const bass = new WorldsEndRings(), treble = new WorldsEndRings();
            run(bass, make(0), .3);
            run(treble, make(1), .3);
            expect(furthestAhead(bass)).toBeLessThan(bass.count/4);
            expect(furthestAhead(treble)).toBeGreaterThan(treble.count*3/4);
        }
    });

    it('turns the whole net one way, slowly on in silence and faster when loud', () => {
        const still = new WorldsEndRings(), loud = new WorldsEndRings();
        run(still, bands([0, 0, 0, 0, 0, 0]), 5);
        run(loud, bands([1, 1, 1, 1, 1, 1]), 5);
        expect(still.whole).toBeCloseTo(5*end.turn.idle, 2);
        expect(steepest(still)).toBeLessThan(1e-9);
        expect(loud.whole).toBeGreaterThan(2*still.whole);
    });

    it('falls back in line once the band is quiet', () => {
        const rings = new WorldsEndRings();
        run(rings, bands([1, 0, 0, 0, 0, 0]), 1);
        const askew = steepest(rings);
        run(rings, bands([0, 0, 0, 0, 0, 0]), 20);
        expect(steepest(rings)).toBeLessThan(askew/20);
    });

    it('never winds the net up, however long and harsh the music', () => {
        const rings = new WorldsEndRings();
        let most = 0;
        for (let t = 0; t < 120; t += dt) {
            const on = Math.floor(t*2)%2;
            rings.advance(bands([on, 1-on, on, 1-on, on, 1-on]), 0, dt);
            most = Math.max(most, steepest(rings));
        }
        expect(most).toBeLessThan(4*cell);
    });

    it('stays steady through a long frame', () => {
        const rings = new WorldsEndRings();
        for (let i = 0; i < 20; i++) rings.advance(bands([i%2, 0, 1, 0, 1, i%2]), 0, 1);
        expect(rings.angles.every(Number.isFinite)).toBe(true);
        expect(steepest(rings)).toBeLessThan(6*cell);
    });

    it('lets every ring keep its angle as it moves out a place', () => {
        const motion = new WorldsEndMotion(), audio = new FakeAudio();
        let births = 0, most = 0;
        for (let f = 0; f < 40*60; f++) {
            const before = Math.floor(motion.flow), was = Float64Array.from(motion.rings.ahead);
            audio.step(dt);
            motion.advance(audio, audio.getBeat(), dt);
            const born = +(Math.floor(motion.flow) !== before);
            births += born;
            for (let i = born; i < was.length; i++) most = Math.max(most, Math.abs(motion.rings.ahead[i]-was[i-born]));
        }
        expect(births).toBeGreaterThan(10);
        expect(most/dt).toBeLessThan(1);        // radians a second
    });
});
