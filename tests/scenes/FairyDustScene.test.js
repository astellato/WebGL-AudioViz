import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { clockRate, fairyDustSceneDefinition, flight } from '../../scripts/scenes/FairyDustScene.js';
import { FAIRY_DUST } from '../../scripts/config.js';

globalThis.window ??= { innerWidth: 1280, innerHeight: 720 };

const renderer = { render() {}, getPixelRatio: () => 1, getSize: (target) => target.set(1280, 720) };
const context = { renderer, width: 1280, height: 720, pixelRatio: 1, platformMobile: false };
const quiet = { onBeat: false, strength: 0 };
const DT = 1 / 60;

const audioAt = (...levels) => ({ getAverage: (i) => levels[i % levels.length] });

function run(scene, seconds, audio, beats = quiet) {
    for (let t = 0; t < seconds; t += DT) scene.onUpdate(audio, beats, DT);
    return scene;
}

const play = (seconds, audio) => run(fairyDustSceneDefinition.create(context), seconds, audio);

describe('the dust clock', () => {
    it('runs in slow motion in silence and at full rate when loud', () => {
        expect(clockRate(0, 0)).toBeCloseTo(FAIRY_DUST.idleRate);
        expect(clockRate(1, 0)).toBeCloseTo(FAIRY_DUST.fullRate);
        expect(play(4, audioAt(0)).clock).toBeLessThan(play(4, audioAt(0.8)).clock / 3);
    });

    it('lurches on a beat and settles again', () => {
        const scene = play(4, audioAt(0.5));
        const cruise = scene.rate;
        scene.onUpdate(audioAt(0.5), { onBeat: true, strength: 1 }, DT);
        run(scene, 0.1, audioAt(0.5));
        expect(scene.rate).toBeGreaterThan(cruise * 1.02);
        run(scene, 4, audioAt(0.5));
        expect(scene.rate).toBeCloseTo(cruise, 1);
    });

    it('wraps without a seam', () => {
        expect(FAIRY_DUST.loop % FAIRY_DUST.life).toBe(0);
        for (const f of FAIRY_DUST.fairies) {
            const start = flight(f, 1.5, new THREE.Vector3());
            expect(flight(f, 1.5 + FAIRY_DUST.loop, new THREE.Vector3()).distanceTo(start)).toBeCloseTo(0);
        }
        const scene = play(1, audioAt(1));
        scene.clock = FAIRY_DUST.loop - 0.01;
        run(scene, 1, audioAt(1));
        expect(scene.clock).toBeLessThan(FAIRY_DUST.loop / 2);
    });

    it('remembers sound for longer than shed dust lasts', () => {
        expect(FAIRY_DUST.historySamples / FAIRY_DUST.historyRate).toBeGreaterThan(FAIRY_DUST.life);
    });
});

it('keeps each band in the history, newest first', () => {
    const levels = [.1, .2, .3, .4, .5, .6];
    const scene = play(3, audioAt(...levels));
    const row = FAIRY_DUST.historySamples * 4;
    const heard = [...scene.historyData.slice(0, 4), ...scene.historyData.slice(row, row + 2)];
    heard.forEach((value, i) => expect(value / 255).toBeCloseTo(levels[i], 2));

    run(scene, 0.4, audioAt(0));
    expect(scene.historyData[1]).toBeLessThan(0.2 * 255 * 0.1);
    expect(scene.historyData[30 * 4]).toBeGreaterThan(0);
});

it('flashes on a beat at once but eases the mesh into it', () => {
    const scene = play(4, audioAt(0.5));
    let swell = scene.uniforms.uSwell.value;
    let rate = scene.rate;
    scene.onUpdate(audioAt(0.5), { onBeat: true, strength: 1 }, DT);
    expect(scene.uniforms.uBeat.value).toBe(1);

    let peak = 0;
    for (let i = 0; i < 60; i++) {
        expect(Math.abs(scene.uniforms.uSwell.value - swell)).toBeLessThan(0.15);
        expect(Math.abs(scene.rate - rate)).toBeLessThan(0.02);
        ({ rate } = scene);
        swell = scene.uniforms.uSwell.value;
        peak = Math.max(peak, swell);
        scene.onUpdate(audioAt(0.5), quiet, DT);
    }
    expect(peak).toBeGreaterThan(0.4);
});

describe('changing figure', () => {
    const [first, second, third] = FAIRY_DUST.variants;
    const figures = ({ uniforms: u }) => [u.uFigureBefore.value, u.uFigure.value];

    it('crumbles one figure into the next', () => {
        const scene = fairyDustSceneDefinition.create(context);
        scene.setVariant(1);
        run(scene, DT, audioAt(0.5));
        expect(figures(scene)).toEqual([first.figure, second.figure]);
        expect(scene.uniforms.uMorph.value).toBeLessThan(0.1);
        run(scene, FAIRY_DUST.morphSeconds + 0.1, audioAt(0.5));
        expect(scene.uniforms.uMorph.value).toBe(1);
        expect(figures(scene)).toEqual([first.figure, second.figure]);
    });

    it('finishes the one under way before starting another', () => {
        const scene = fairyDustSceneDefinition.create(context);
        scene.setVariant(1);
        run(scene, 1, audioAt(0.5));
        scene.setVariant(2);
        run(scene, 0.5, audioAt(0.5));
        expect(figures(scene)).toEqual([first.figure, second.figure]);
        run(scene, FAIRY_DUST.morphSeconds, audioAt(0.5));
        expect(figures(scene)).toEqual([second.figure, third.figure]);
    });

    it('leaves the figure alone when the same variant is set again', () => {
        const scene = fairyDustSceneDefinition.create(context);
        scene.setVariant(0);
        run(scene, 1, audioAt(0.5));
        expect(scene.uniforms.uMorph.value).toBe(1);
    });
});

it('every variant is complete', () => {
    for (const v of FAIRY_DUST.variants) {
        expect(v.colors, v.name).toHaveLength(4);
        expect(v.threads, v.name).toHaveLength(2);
        expect(v.exposure, v.name).toBeGreaterThan(0);
    }
    expect(new Set(FAIRY_DUST.variants.map((v) => v.figure)).size).toBe(FAIRY_DUST.variants.length);
});

it('draws fewer, brighter grains on a GPU that cannot keep up, down to a floor', () => {
    const scene = fairyDustSceneDefinition.create(context);
    scene.build();
    const { grains } = FAIRY_DUST.desktop;
    const gain = scene.uniforms.uGain.value;
    expect(scene.mesh.geometry.drawRange.count).toBe(grains);
    for (let t = 0; t < 20; t += .04) scene.onUpdate(audioAt(0.5), quiet, .04);
    expect(scene.quality).toBe(FAIRY_DUST.minQuality);
    expect(scene.mesh.geometry.drawRange.count).toBe(Math.round(grains * FAIRY_DUST.minQuality));
    expect(scene.uniforms.uGain.value).toBeGreaterThan(gain);
});
