import { expect, it } from 'vitest';
import * as THREE from 'three';
import { POLYWORLD as world } from '../../scripts/config.js';
import { buildMap, faceAt } from '../../scripts/scenes/PolyworldMap.js';
import { PolyworldFlight } from '../../scripts/scenes/PolyworldFlight.js';
import { wingbeat, leadHeading } from '../../scripts/scenes/PolyworldFlock.js';
import { PolyworldLanterns } from '../../scripts/scenes/PolyworldLanterns.js';
import { PolyworldMoonlight } from '../../scripts/scenes/PolyworldMoonlight.js';

const map = buildMap();
const defines = { MAP_SIZE: '192.0', WAVE_COUNT: 3 };
const uniforms = () => ({
    uLights: { value: Array.from({ length: world.lanterns.lights }, () => new THREE.Vector4()) },
});

it('finds the triangle under a point, including across the seam', () => {
    for (const [i, cell] of map.cells.entries()) {
        if (i % 97) continue;
        for (const face of [cell.top, cell.bottom]) {
            expect(faceAt(map, face.x, face.z)).toBe(face);
            expect(faceAt(map, face.x + world.size, face.z - world.size)).toBe(face);
        }
    }
});

it('flaps once per beat, or per two at fast tempos, and glides at a set rate without one', () => {
    expect(wingbeat(120)).toBe(2);
    expect(wingbeat(240)).toBe(2);
    expect(wingbeat(60)).toBe(2);
    expect(wingbeat(0)).toBeCloseTo(1.9);
});

it('turns the flock ahead of the camera', () => {
    const flight = new PolyworldFlight();
    Object.assign(flight, { turn: world.turnAngle, turnTime: .2, course: 0 });
    flight.angle = leadHeading(flight, 0);
    expect(leadHeading(flight, .7)).toBeGreaterThan(flight.angle + .1);
    flight.turn = 0;
    expect(leadHeading(flight, .7)).toBe(flight.angle);
});

it('releases lanterns on beats and retires them after their life', () => {
    const lanterns = new PolyworldLanterns(map, uniforms(), defines);
    const flight = new PolyworldFlight();
    lanterns.update(flight, {}, { onBeat: true, strength: 1 }, 1/60);
    const live = lanterns.pool.filter(l => l.life);
    expect(live).toHaveLength(world.lanterns.perBeat);
    lanterns.update(flight, {}, { onBeat: true, strength: 1 }, 1/60);
    expect(lanterns.pool.filter(l => l.life)).toHaveLength(world.lanterns.perBeat); // inside the interval
    for (let i = 0; i < 60*world.lanterns.lifeSeconds*1.3; i++) lanterns.update(flight, {}, {}, 1/60);
    expect(lanterns.pool.every(l => !l.life)).toBe(true);
    expect(lanterns.lights.every(v => v.w === 0)).toBe(true);
});

it('releases lanterns only from land, never over open water', () => {
    const lanterns = new PolyworldLanterns(map, uniforms(), defines);
    const flight = new PolyworldFlight();
    const released = [];
    for (let beat = 0; beat < 40; beat++) {
        flight.x = (flight.x + 7.3) % world.size; // pass over plenty of coast and sea
        lanterns.update(flight, {}, { onBeat: true, strength: 1 }, world.lanterns.interval);
        for (const l of lanterns.pool) if (l.life && l.age === world.lanterns.interval) released.push({ ...l });
    }
    expect(released.length).toBeGreaterThan(20);
    for (const l of released) {
        const x = l.x - (.34)*l.age, z = l.z + .16*l.age; // undo the drift in still air
        expect(faceAt(map, x, z).land).toBe(1);
    }
});

it('drifts shafts of moonlight in from ahead, staggered, and feeds their pools to the terrain', () => {
    const u = { ...uniforms(), uMoon: { value: Array.from({ length: world.moonlight.shafts }, () => new THREE.Vector4()) } };
    const moonlight = new PolyworldMoonlight(u, { ...defines, SHAFT_COUNT: world.moonlight.shafts });
    const flight = new PolyworldFlight();
    for (let i = 0; i < 60; i++) moonlight.update(flight, {}, {}, 1/60);
    expect(u.uMoon.value.filter(v => v.w > 0)).toHaveLength(1);
    for (let i = 0; i < 60*9; i++) moonlight.update(flight, {}, {}, 1/60);
    const lit = u.uMoon.value.filter(v => v.w > 0);
    expect(lit).toHaveLength(world.moonlight.shafts);
    for (const v of lit) {
        expect(Math.hypot(v.x - flight.x, v.y - flight.z)).toBeLessThan(world.size/2);
        expect(v.z).toBeGreaterThanOrEqual(world.moonlight.radius[0]);
    }
});

it('lights the ground from the nearest lanterns, unwrapped around the camera', () => {
    const lanterns = new PolyworldLanterns(map, uniforms(), defines);
    const flight = new PolyworldFlight();
    flight.x = flight.z = .5; // near the seam, so some lanterns sit across it
    const { lights } = world.lanterns;
    for (let beat = 0; beat < 8; beat++) {
        lanterns.update(flight, {}, { onBeat: true, strength: 1 }, world.lanterns.interval);
    }
    const live = lanterns.pool.filter(l => l.life).length;
    expect(live).toBeGreaterThan(lights);
    const distances = lanterns.lights.map(v => Math.hypot(v.x - flight.x, v.z - flight.z));
    expect(lanterns.lights.every(v => v.w > 0)).toBe(true);
    expect(distances.every((d, i) => !i || d >= distances[i-1])).toBe(true);
    expect(Math.max(...distances)).toBeLessThan(world.size/2);
});
