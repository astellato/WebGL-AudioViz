import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bend, flightSpeed, tunnelSceneDefinition } from '../../scripts/scenes/TunnelScene.js';
import { TUNNEL } from '../../scripts/config.js';

globalThis.window ??= { innerWidth: 1280, innerHeight: 720 };

const renderer = { render() {}, getPixelRatio: () => 1, getSize: (target) => target.set(1280, 720) };
const context = { renderer, width: 1280, height: 720, pixelRatio: 1, platformMobile: false };
const quiet = { onBeat: false, strength: 0 };
const DT = 1 / 60;

function audioAt({ bpm = 120, levels = [.5, .5, .5, .5, .5, .5] } = {}) {
    return { getBpm: () => bpm, getAverage: (i) => levels[i] };
}

function fly(seconds, audio, beats = quiet) {
    const scene = tunnelSceneDefinition.create(context);
    for (let t = 0; t < seconds; t += DT) scene.onUpdate(audio, beats, DT);
    return scene;
}

describe('tempo', () => {
    it('covers one stride of pipe per beat', () => {
        expect(flightSpeed(120, 1, 4)).toBeCloseTo(8);
        expect(flightSpeed(60, 1, 4)).toBeCloseTo(4);
    });

    it('keeps drifting before a tempo is found, and in silence', () => {
        expect(flightSpeed(0, 1, 4)).toBeCloseTo(4 * TUNNEL.restingBpm / 60);
        expect(flightSpeed(120, 0, 4)).toBeCloseTo(8 * TUNNEL.idleFlow);
    });

    it('scales with audio strength, from barely moving to full speed', () => {
        expect(flightSpeed(120, 0, 4)).toBeLessThan(0.25);
        expect(flightSpeed(120, TUNNEL.fullFlow / 2, 4) / flightSpeed(120, 1, 4)).toBeCloseTo(0.5, 1);
        expect(flightSpeed(120, TUNNEL.fullFlow, 4)).toBeCloseTo(8);
    });

    it('flies a faster song faster', () => {
        expect(fly(8, audioAt({ bpm: 160 })).speed / fly(8, audioAt({ bpm: 80 })).speed).toBeCloseTo(2, 1);
    });

    it('eases into a new tempo instead of jumping', () => {
        const scene = fly(8, audioAt({ bpm: 80 }));
        const before = scene.speed;
        scene.onUpdate(audioAt({ bpm: 160 }), quiet, DT);
        expect(scene.speed).toBeGreaterThan(before);
        expect(scene.speed).toBeLessThan(before * 1.05);
    });
});

it('every variant loops without a seam', () => {
    for (const { name, stride, cells, colors } of TUNNEL.variants) {
        expect(TUNNEL.loop % stride, name).toBe(0);
        expect(Number.isInteger(cells), name).toBe(true);
        expect(colors, name).toHaveLength(4);
    }
    const start = bend(1.5, new THREE.Vector3());
    const end = bend(1.5 + TUNNEL.loop, new THREE.Vector3());
    expect(end.x).toBeCloseTo(start.x);
    expect(end.y).toBeCloseTo(start.y);

    const scene = tunnelSceneDefinition.create(context);
    TUNNEL.variants.forEach((variant, i) => {
        scene.setVariant(i);
        // The lattice repeats every two cells.
        expect((scene.uniforms.uGrid.value * TUNNEL.loop) % 2, variant.name).toBeCloseTo(0);
    });
});

it('wraps its travel and keeps the camera on the center line', () => {
    const scene = fly(60, audioAt({ bpm: 180 }));
    expect(scene.travel).toBeGreaterThanOrEqual(0);
    expect(scene.travel).toBeLessThan(TUNNEL.loop);
    const center = bend(scene.travel, new THREE.Vector3());
    expect(scene.uniforms.uEye.value.distanceTo(center)).toBeCloseTo(0);
    expect(scene.uniforms.uView.value.determinant()).toBeCloseTo(1);
});

it('sends each band down the pipe from the viewer', () => {
    const levels = [.1, .2, .3, .4, .5, .6];
    const scene = fly(.5, audioAt({ levels }));
    const row = TUNNEL.historySamples * 4;
    const heard = [...scene.historyData.slice(0, 4), ...scene.historyData.slice(row, row + 2)];
    heard.forEach((value, i) => expect(value / 255).toBeCloseTo(levels[i], 2));

    const silence = audioAt({ levels: [0, 0, 0, 0, 0, 0] });
    for (let i = 0; i < 10; i++) scene.onUpdate(silence, quiet, DT);
    expect(scene.historyData[0]).toBe(0);              // here, now
    expect(scene.historyData[20 * 4]).toBeGreaterThan(0);   // still on its way
});

it('surges on a beat and settles again', () => {
    const scene = fly(4, audioAt());
    const step = (beats) => {
        const from = scene.travel;
        scene.onUpdate(audioAt(), beats, DT);
        return (scene.travel - from + TUNNEL.loop) % TUNNEL.loop;
    };
    const cruise = step(quiet);
    expect(step({ onBeat: true, strength: 1 })).toBeGreaterThan(cruise * 1.2);
    for (let i = 0; i < 120; i++) scene.onUpdate(audioAt(), quiet, DT);
    expect(step(quiet)).toBeCloseTo(cruise, 2);
});

it('drops resolution on a GPU that cannot keep up, down to a floor', () => {
    const scene = fly(3, audioAt());
    expect(scene.quality).toBe(1);
    for (let t = 0; t < 20; t += .04) scene.onUpdate(audioAt(), quiet, .04);
    expect(scene.quality).toBe(TUNNEL.minQuality);
});

it('lets a host move the slow-frame limit through its tuning', () => {
    expect(tunnelSceneDefinition.tuning).toEqual({ slowFrameSeconds: TUNNEL.slowFrameSeconds });
    const capped = tunnelSceneDefinition.create({ ...context, tuning: { slowFrameSeconds: 1 / 26 } });
    for (let t = 0; t < 10; t += 1 / 30) capped.onUpdate(audioAt(), quiet, 1 / 30);
    expect(capped.quality).toBe(1);
    const stock = tunnelSceneDefinition.create(context);
    for (let t = 0; t < 10; t += 1 / 30) stock.onUpdate(audioAt(), quiet, 1 / 30);
    expect(stock.quality).toBeLessThan(1);
});
