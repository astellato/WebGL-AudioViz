import { describe, expect, it } from 'vitest';
import { PolyworldFlight } from '../../scripts/scenes/PolyworldFlight.js';
import { POLYWORLD as world } from '../../scripts/config.js';

const quiet = { getAverage: () => 0, getRelativeTotal: () => 0 };
const loud = { getAverage: () => 1, getRelativeTotal: () => 1 };
const impact = { onBeat: true, location: .5, strength: 1 };

function run(flight, audio, seconds, fps = 60) {
    for (let i = 0; i < Math.round(seconds*fps); i++) flight.advance(audio,{},1/fps);
}

describe('Polyworld flight', () => {
    it('drifts in silence and eases toward the same cruising speed across frame rates', () => {
        const slow = new PolyworldFlight(), fast = new PolyworldFlight();
        run(slow,quiet,1,30);
        run(fast,quiet,1,120);
        expect(slow.z).toBeLessThan(world.start.z);
        expect(slow.speed).toBe(world.idleSpeed);
        expect(slow.flow).toBeGreaterThan(0);
        run(slow,loud,1,30);
        run(fast,loud,1,120);
        expect(slow.speed).toBeGreaterThan(world.idleSpeed);
        expect(slow.speed).toBeLessThan(world.peakSpeed);
        expect(fast.speed).toBeCloseTo(slow.speed,1);
        expect(fast.x).toBeCloseTo(slow.x,1);
        expect(fast.z).toBeCloseTo(slow.z,1);
    });

    it('banks gradually on a sustained change, never on a single beat', () => {
        const f = new PolyworldFlight();
        run(f,quiet,world.change.cooldownSeconds+1);
        f.advance(loud,impact,1/60);
        expect(f.turn).toBe(0);
        let maxStep = 0, maxBank = 0;
        for (let i = 0; i < 60*(world.turnSeconds+2); i++) {
            const last = f.angle;
            f.advance(loud,{},1/60);
            maxStep = Math.max(maxStep,Math.abs(f.angle-last));
            maxBank = Math.max(maxBank,Math.abs(f.bank));
        }
        expect(maxStep*60*180/Math.PI).toBeLessThan(40); // degrees per second, including drift
        expect(maxBank).toBeGreaterThan(.5);
        expect(f.bank).toBeCloseTo(0);
        expect(Math.abs(f.heading-world.start.heading)).toBeCloseTo(world.turnAngle);
    });

    it('reaches triple the original top speed while the beat fronts still pass the camera', () => {
        const f = new PolyworldFlight();
        run(f,loud,8);
        expect(f.speed).toBeCloseTo(3*6.8,2);
        expect((world.rippleSpeed-f.speed)*world.rippleSeconds).toBeGreaterThan(world.altitude);
    });

    it('can finish two opposite banks in six seconds of changing music', () => {
        const f = new PolyworldFlight();
        const bass = { getAverage: i => Number(i < 2), getRelativeTotal: () => .6 };
        const treble = { getAverage: i => Number(i > 3), getRelativeTotal: () => .6 };
        run(f,quiet,3);
        run(f,bass,3);
        expect(f.heading).toBeCloseTo(world.start.heading+world.turnAngle);
        run(f,treble,3);
        expect(f.heading).toBeCloseTo(world.start.heading);
        expect(f.turn).toBe(0);
    });

    it('keeps impacts anchored across a map wrap and retires each wave independently', () => {
        const f = new PolyworldFlight();
        f.z = .1;
        f.advance(quiet,impact,1/60);
        const first = f.waves[0].clone();
        run(f,quiet,world.rippleInterval);
        expect(f.z).toBeGreaterThan(world.size-1);
        f.advance(quiet,{ ...impact, location: 0, strength: .2 },1/60);
        expect(f.waves[0].x).toBe(first.x);
        expect(f.waves[0].y).toBe(first.y);
        expect(f.waves[0].z).toBeGreaterThan(world.rippleInterval);
        expect(f.waves[1].w).toBeGreaterThan(0);
        expect(f.waves[1].w).toBeLessThan(first.w);
        run(f,quiet,world.rippleSeconds-.15);
        expect(f.waves[0].w).toBe(0);
        expect(f.waves[1].w).toBeGreaterThan(0);
        run(f,quiet,.2);
        expect(f.waves.every(w => !w.w)).toBe(true);
    });

    it('starts the arc at the camera with its centre far behind, even at the edges of the fan', () => {
        for (const location of [0,.5,1]) {
            const f = new PolyworldFlight();
            f.advance(loud,{ ...impact, location },1/60);
            const dx = f.waves[0].x-f.x, dz = f.waves[0].y-f.z;
            expect(Math.hypot(dx,dz)).toBeCloseTo(world.rippleRadius);
            expect(dx*Math.sin(f.angle)-dz*Math.cos(f.angle)).toBeLessThan(-2*world.altitude);
        }
        // The camera must never start tracking another copy of a live source.
        expect(world.rippleRadius+world.peakSpeed*world.rippleSeconds).toBeLessThan(world.size/2);
    });

    it('launches on alternate beats at 120 BPM without queuing skipped beats', () => {
        const f = new PolyworldFlight();
        const launched = [];
        for (let frame = 0; frame < 240; frame++) {
            f.advance(loud,frame % 30 === 0 ? impact : {},1/60);
            if (f.waves.some(w => w.w && w.z === 0)) launched.push(frame);
        }
        expect(launched).toEqual([0,60,120,180]);
        expect(f.waves.filter(w => w.w)).toHaveLength(1);
    });
});
