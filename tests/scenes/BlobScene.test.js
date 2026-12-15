import { describe, expect, it } from 'vitest';
import { blobSceneDefinition } from '../../scripts/scenes/BlobScene.js';
import { BLOB } from '../../scripts/config.js';

// The stock AfterimagePass sizes itself from the window when it is built.
globalThis.window ??= { innerWidth: 1280, innerHeight: 720 };

const renderer = { render() {}, getPixelRatio: () => 1, getSize: (target) => target.set(1280, 720) };
const context = { renderer, width: 1280, height: 720, pixelRatio: 1, platformMobile: false };
const quiet = { onBeat: false, strength: 0 };

function create(tuning) {
    const scene = blobSceneDefinition.create({ ...context, tuning });
    scene.activate();
    return scene;
}

function audioAt(level) {
    return { getAverage: () => level, getRelativeTotal: () => level };
}

describe('Blob tuning', () => {
    it('reacts at full strength by default', () => {
        const scene = create();
        expect(scene.tuning).toEqual(BLOB);
        scene.onUpdate(audioAt(0.5), quiet, 1 / 60);
        expect(scene.uNoiseDensity).toBeCloseTo(1.0);
        expect(scene.uNoiseStrength).toBeCloseTo(0.15 + 1.5 * 0.5);
    });

    it('scales its response by a host\'s audio sensitivity', () => {
        const full = create();
        const tame = create({ audioSensitivity: 0.5 });
        full.onUpdate(audioAt(0.8), { onBeat: true, strength: 1 }, 1 / 60);
        tame.onUpdate(audioAt(0.8), { onBeat: true, strength: 1 }, 1 / 60);
        expect(tame.uNoiseDensity).toBeCloseTo(full.uNoiseDensity / 2);
        expect(tame.blobUniforms.uDisplace.value).toBeCloseTo(full.blobUniforms.uDisplace.value / 2);
    });

    it('shows the outline only inside the level range, judged on the unscaled level', () => {
        const scene = create();
        const outline = (level) => {
            scene.onUpdate(audioAt(level), quiet, 1 / 60);
            return scene.postProcess.sobelPass.enabled;
        };
        expect(outline(0.85)).toBe(false);
        expect(outline(0.95)).toBe(true);
        expect(outline(0.99)).toBe(false);

        const loudOnly = create({ audioSensitivity: 0.5, outlineAbove: 0.92, outlineBelow: Infinity });
        loudOnly.onUpdate(audioAt(0.99), quiet, 1 / 60);
        expect(loudOnly.postProcess.sobelPass.enabled).toBe(true);
    });

    it('rejects a knob the scene does not have', () => {
        expect(() => create({ sensitivity: 0.5 })).toThrow(/unknown tuning "sensitivity"/);
    });
});

describe('Blob post-processing', () => {
    it('ends with the film grain, which also does the output conversion: no OutputPass', () => {
        const scene = create();
        const passes = scene.postProcess.composer.passes;
        expect(passes.at(-1)).toBe(scene.postProcess.filmPass);
        expect(passes.some((pass) => pass.isOutputPass)).toBe(false);
        expect(scene.postProcess.filmPass.material.fragmentShader).toContain('#include <colorspace_fragment>');
    });
});
