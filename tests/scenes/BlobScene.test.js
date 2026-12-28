import { describe, expect, it } from 'vitest';
import { blobSceneDefinition, waveHeights } from '../../scripts/scenes/BlobScene.js';
import { BLOB, BLOB_SHAPE } from '../../scripts/config.js';

const DT = 1 / 60;
const quiet = { onBeat: false, strength: 0 };
const beat = { onBeat: true, strength: 1 };

function create({ tuning, ...overrides } = {}) {
    const calls = [];
    const renderer = {
        setRenderTarget: (target) => calls.push(target ? 'target' : 'screen'),
        render: () => calls.push('draw'),
    };
    const scene = blobSceneDefinition.create({
        renderer, width: 1280, height: 720, pixelRatio: 1, platformMobile: false, tuning, ...overrides,
    });
    scene.activate();
    return Object.assign(scene, { calls });
}

const audioAt = (level) => ({ getAverage: () => level, getRelativeTotal: () => level });
const sum = (values) => values.reduce((total, value) => total + value, 0);
const settle = (scene, level) => { for (let i = 0; i < 120; i++) scene.onUpdate(audioAt(level), quiet, DT); };

describe('Blob surface', () => {
    it('keeps a gentle shape in silence and grows each wave with its own band', () => {
        const silent = waveHeights([0, 0, 0, 0, 0, 0]);
        expect(silent).toEqual(BLOB_SHAPE.waves.map(({ rest }) => rest));
        const bass = waveHeights([1, 0, 0, 0, 0, 0]);
        expect(bass[0]).toBeCloseTo(BLOB_SHAPE.waves[0].rest + BLOB_SHAPE.waves[0].height);
        expect(bass.slice(1)).toEqual(silent.slice(1));
    });

    it('caps the waves together, however loud every band is', () => {
        for (const level of [1, 3]) {
            expect(sum(waveHeights(new Array(6).fill(level)))).toBeCloseTo(BLOB_SHAPE.maxHeight);
        }
    });

    it('moves at the same rate whatever the frame rate', () => {
        const slow = create(), fast = create();
        for (let i = 0; i < 30; i++) slow.onUpdate(audioAt(0.6), quiet, 1 / 30);
        for (let i = 0; i < 120; i++) fast.onUpdate(audioAt(0.6), quiet, 1 / 120);
        expect(slow.uniforms.heights.value[0]).toBeCloseTo(fast.uniforms.heights.value[0]);
        expect(slow.uniforms.waves.value[0].w).toBeCloseTo(fast.uniforms.waves.value[0].w);
    });

    it('sends one ring per beat, and none while the last has just left', () => {
        const scene = create();
        const lit = () => scene.uniforms.ripplePower.value.filter((power) => power > 0).length;
        scene.onUpdate(audioAt(0.5), quiet, DT);
        expect(lit()).toBe(0);
        scene.onUpdate(audioAt(0.5), beat, DT);
        expect(lit()).toBe(1);
        scene.onUpdate(audioAt(0.5), beat, DT);
        expect(lit()).toBe(1);
        for (let t = 0; t < BLOB_SHAPE.ripples.interval; t += DT) scene.onUpdate(audioAt(0.5), quiet, DT);
        scene.onUpdate(audioAt(0.5), beat, DT);
        expect(lit()).toBe(2);
    });
});

describe('Blob star trails', () => {
    it('run back from each star, longer in louder music', () => {
        const quietScene = create(), loud = create();
        settle(quietScene, 0);
        settle(loud, 1);
        settle(loud, 1);
        const { idleSpeed, speed, trail, count } = BLOB_SHAPE.stars;
        expect(quietScene.uniforms.trail.value).toBeCloseTo(idleSpeed * trail.seconds, 2);
        expect(loud.uniforms.trail.value).toBeCloseTo((idleSpeed + speed) * trail.seconds, 2);
        const { position, age } = loud.trails.geometry.attributes;
        expect(position.count).toBe(count * trail.segments * 2);
        expect(age.array[0]).toBe(0);
        expect(age.array[trail.segments * 2 - 1]).toBe(1);
        expect([...position.array.slice(0, 3)]).toEqual([...position.array.slice(3, 6)]);
    });

    it('turn with the strength of the music, and bend their trails to match', () => {
        const turned = (level) => {
            const scene = create();
            settle(scene, level);   // two seconds
            return scene.uniforms;
        };
        const { turnSpeed, trail } = BLOB_SHAPE.stars;
        expect(turned(0).turn.value).toBe(0);
        // Two seconds at full speed, less the moment it takes to get there.
        const full = turned(1).turn.value;
        expect(full).toBeGreaterThan(turnSpeed * 1.5);
        expect(full).toBeLessThan(turnSpeed * 2);
        expect(turned(0.5).turn.value).toBeCloseTo(full / 4);
        const steady = create();
        settle(steady, 1);
        settle(steady, 1);
        expect(steady.uniforms.twist.value).toBeCloseTo(turnSpeed * trail.seconds, 2);
    });
});

describe('Blob speeds', () => {
    it('do not jerk when the level jumps from one frame to the next', () => {
        const scene = create();
        settle(scene, 0.2);
        const before = scene.uniforms.turn.value;
        scene.onUpdate(audioAt(0.2), quiet, DT);
        const slow = scene.uniforms.turn.value - before;
        scene.onUpdate(audioAt(1), quiet, DT);
        const next = scene.uniforms.turn.value - before - slow;
        expect(next).toBeGreaterThan(slow);
        expect(next).toBeLessThan(slow * 2);
    });
});

describe('Blob tuning', () => {
    it('reacts at full strength by default, and less for a less sensitive host', () => {
        const full = create(), tame = create({ tuning: { audioSensitivity: 0.5 } });
        expect(full.tuning).toEqual(BLOB);
        settle(full, 0.4);
        settle(tame, 0.4);
        const { rest, height } = BLOB_SHAPE.waves[0];
        expect(full.uniforms.heights.value[0]).toBeCloseTo(rest + height * 0.4);
        expect(tame.uniforms.heights.value[0]).toBeCloseTo(rest + height * 0.2);
    });

    it('rejects a knob the scene does not have', () => {
        expect(() => create({ tuning: { outlineAbove: 0.5 } })).toThrow(/unknown tuning "outlineAbove"/);
    });
});

describe('Blob rendering', () => {
    it('draws once into its target, then smooths and converts it in a single pass', () => {
        const scene = create();
        expect(scene.postProcess).toBeNull();
        expect(scene.screen.material.fragmentShader).toContain('#include <colorspace_fragment>');
        scene.update(audioAt(0.5), quiet, DT);
        expect(scene.calls).toEqual(['target', 'draw', 'screen', 'draw']);
    });

    it('sizes the target in physical pixels and follows a resize', () => {
        const scene = create({ width: 411, height: 914, pixelRatio: 1.5 });
        expect([scene.target.width, scene.target.height]).toEqual([616, 1371]);
        expect(scene.screen.material.uniforms.resolution.value.toArray()).toEqual([1 / 616, 1 / 1371]);
        expect(scene.camera.zoom).toBeLessThan(1);  // a portrait phone sees the whole blob
        scene.resize(914, 411, 1.5);
        expect([scene.target.width, scene.target.height]).toEqual([1371, 616]);
        expect(scene.camera.zoom).toBe(1);
    });

    it('keeps the saved variants in their places and gives each a surface', () => {
        const { variants } = blobSceneDefinition;
        expect(variants.slice(0, 5).map(({ name }) => name)).toEqual(['Default', 'Ember', 'Lagoon', 'Violet', 'Monochrome']);
        const scene = create();
        variants.forEach((variant, i) => {
            scene.setVariant(i);
            expect(scene.uniforms.surface.value).toBeGreaterThanOrEqual(0);
            expect(scene.uniforms.mid.value.getHexString()).toBe(variant.mid.slice(1));
        });
    });
});
