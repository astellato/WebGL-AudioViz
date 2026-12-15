import { it, expect } from 'vitest';
import * as THREE from 'three';
import { TrainRun, makeTrain, trackCurve, trackRadius } from '../../scripts/scenes/ToyTrain.js';
import { presentLayout, bowRise } from '../../scripts/scenes/ChristmasRoom.js';
import { CHRISTMAS } from '../../scripts/config.js';

const settings = CHRISTMAS.train;
const perBeat = bpm => 2*Math.PI*settings.wheelRadius*bpm/60;

function play(run, levels, seconds, dt = 1/60) {
    let puffs = 0;
    for (let t = 0; t < seconds; t += dt) puffs += run.update(levels, dt);
    return puffs;
}

it('turns the drivers once per beat at cruising speed and idles in silence', () => {
    const run = new TrainRun(10);
    play(run, { bpm: 120, loudness: .8 }, 12);
    expect(run.speed).toBeCloseTo(perBeat(120), 2);
    play(run, { bpm: 90, loudness: .8 }, 12);
    expect(run.speed).toBeCloseTo(perBeat(90), 2);
    play(run, { bpm: 90, loudness: 0 }, 20);
    expect(run.speed).toBeCloseTo(settings.idleSpeed, 2);
    expect(run.speed).toBeGreaterThan(0);
});

it('cruises at the fallback tempo until the analyzer reports one', () => {
    const run = new TrainRun(10);
    play(run, { loudness: .8 }, 12);
    expect(run.speed).toBeCloseTo(perBeat(settings.fallbackBpm), 2);
});

it('surges forward on a sudden bass hit and settles back', () => {
    const run = new TrainRun(10);
    play(run, { bpm: 120, loudness: .8, bass: .1 }, 12);
    const cruise = run.speed;
    play(run, { bpm: 120, loudness: .8, bass: .7 }, .3);
    expect(run.speed).toBeGreaterThan(cruise*1.15);
    play(run, { bpm: 120, loudness: .8, bass: .7 }, 12);
    expect(run.speed).toBeCloseTo(cruise, 2);
});

it('puffs steam more often as the vocal range rises, independently of the bass', () => {
    const quiet = play(new TrainRun(10), { vocal: 0, bass: 1 }, 20);
    const sung = play(new TrainRun(10), { vocal: .6 }, 20);
    expect(quiet).toBeLessThanOrEqual(Math.ceil(settings.idlePuffsPerSecond*20));
    expect(sung).toBeGreaterThan(quiet*5);
    expect(sung).toBeLessThanOrEqual(Math.ceil(settings.puffsPerSecond*20));
});

it('releases puffs from the chimney that rise, drift behind and expire', () => {
    const train = makeTrain(new THREE.Scene(), { reflection: new THREE.Texture(), timber: new THREE.Texture() });
    const frame = vocal => train.update({ bpm: 120, loudness: .8, vocal }, 1/30, 720);
    for (let i = 0; i < 60; i++) frame(.7);
    const live = train.puffs.filter(p => p.age < 1);
    expect(live.length).toBeGreaterThan(2);
    const head = train.lamps[0].position;
    for (const puff of live) {
        expect(puff.position.y).toBeGreaterThan(head.y);
        expect(puff.position.distanceTo(head)).toBeLessThan(1.5);
    }
    // Once the singing stops only the occasional idle puff remains.
    for (let i = 0; i < 150; i++) frame(0);
    expect(train.puffs.filter(p => p.age < 1).length).toBeLessThanOrEqual(2);
});

it('lays the track clear of the hearth and the wainscot', () => {
    const curve = trackCurve();
    const point = new THREE.Vector2();
    for (let i = 0; i < 400; i++) {
        curve.getPointAt(i/400, point);
        // The hearth's stone base ends at x = 2 and z = 1.7; the rails sit
        // 0.07 m either side of the centre line, the cars a little wider.
        expect(point.x > 2.1 || point.y > 1.8).toBe(true);
        expect(point.y).toBeGreaterThan(.3);
    }
});

it('spaces the presents apart and keeps them off the track', () => {
    const presents = presentLayout();
    for (const [i, a] of presents.entries()) {
        const reach = a.w*Math.SQRT1_2+.02;
        for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]]) {
            const r = trackRadius(a.x+dx*reach, a.z+dz*reach);
            expect(Math.abs(r-1)).toBeGreaterThan(.06);
        }
        for (const b of presents.slice(i+1)) {
            const gap = Math.hypot(a.x-b.x, a.z-b.z)-(a.w+b.w)*Math.SQRT1_2;
            expect(gap).toBeGreaterThan(.05);
        }
    }
});

it('fills the oval with presents of many sizes, all low enough to sit under the boughs', () => {
    const inside = presentLayout().filter(p => trackRadius(p.x, p.z) < 1);
    expect(inside.length).toBeGreaterThanOrEqual(20);
    const widths = inside.map(p => p.w);
    expect(Math.max(...widths)-Math.min(...widths)).toBeGreaterThan(.2);
    for (const p of inside) expect(p.h+bowRise).toBeLessThan(CHRISTMAS.tree.boughs);
});
