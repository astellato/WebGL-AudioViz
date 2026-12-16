import { describe, it, expect } from 'vitest';
import { NoToneMapping, SRGBColorSpace, Vector2, WebGLRenderTarget } from 'three';
import { FilmShader } from 'three/addons/shaders/FilmShader.js';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import { outputAfter, bloomOutputShader, UnrealBloomOutputPass } from '../scripts/OutputFusion.js';

const squash = (source) => source.replace(/\s+/g, '');

// Records every draw: the target it went to and the material it used.
function recordingRenderer() {
    const draws = [];
    let target = null;
    return {
        draws,
        autoClear: true, toneMappingExposure: 1, outputColorSpace: SRGBColorSpace, toneMapping: NoToneMapping,
        getClearColor: (color) => color.set(0, 0, 0), getClearAlpha: () => 1, setClearColor() {},
        setRenderTarget(next) { target = next; }, clear() {},
        render(mesh) { draws.push({ target, material: mesh.material }); },
    };
}

describe('outputAfter', () => {
    it('ends main() with the conversion, after the shader has written its colour', () => {
        const fused = squash(outputAfter(FilmShader).fragmentShader);
        const film = squash(FilmShader.fragmentShader);
        expect(fused).toBe(film.slice(0, -1) + '#include<tonemapping_fragment>#include<colorspace_fragment>}');
        expect(FilmShader.fragmentShader).not.toContain('colorspace_fragment');
    });

    it('finds the end of main() when another function follows it', () => {
        const shader = { fragmentShader: 'void main() { if (true) { gl_FragColor = vec4(1.0); } }\nfloat later() { return 1.0; }' };
        expect(squash(outputAfter(shader).fragmentShader)).toBe(
            'voidmain(){if(true){gl_FragColor=vec4(1.0);}#include<tonemapping_fragment>#include<colorspace_fragment>}floatlater(){return1.0;}');
    });

    it('refuses a shader without main()', () => {
        expect(() => outputAfter({ name: 'Partial', fragmentShader: 'float f() { return 1.0; }' })).toThrow(/no main\(\) in Partial/);
    });
});

describe('bloomOutputShader', () => {
    it('adds the bloom as the stock blend does, before the tone mapping and conversion', () => {
        const fused = squash(bloomOutputShader(OutputShader.fragmentShader));
        const read = fused.indexOf('gl_FragColor=texture2D(tDiffuse,vUv)+opacity*texture2D(tBloom,vUv);');
        expect(read).toBeGreaterThan(fused.indexOf('uniformsampler2DtBloom;uniformfloatopacity;'));
        expect(fused.indexOf('sRGBTransferOETF(gl_FragColor)')).toBeGreaterThan(read);
        expect(fused.indexOf('LinearToneMapping(gl_FragColor.rgb)')).toBeGreaterThan(read);
    });

    it('fails loudly if three changes how OutputShader reads its input', () => {
        const changed = OutputShader.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'texture( tDiffuse, vUv )');
        expect(() => bloomOutputShader(changed)).toThrow(/OutputShader/);
    });
});

describe('UnrealBloomOutputPass', () => {
    const size = new Vector2(64, 64);

    it('writes input plus bloom, converted, to the other buffer, and never draws into its input', () => {
        const pass = new UnrealBloomOutputPass(size, 1, 0.5, 0.8);
        const read = new WebGLRenderTarget(64, 64);
        const write = new WebGLRenderTarget(64, 64);
        const renderer = recordingRenderer();
        pass.render(renderer, write, read, 1 / 60, false);

        const shown = renderer.draws.filter((draw) => draw.material.visible);
        expect(shown.at(-1)).toEqual({ target: write, material: pass.output.material });
        expect(shown.some((draw) => draw.target === read)).toBe(false);
        expect(pass.needsSwap).toBe(true);
        expect(pass.output.uniforms.tDiffuse.value).toBe(read.texture);
        expect(pass.output.uniforms.tBloom.value).toBe(pass.renderTargetsHorizontal[0].texture);
        // the stock blend's opacity still applies
        expect(pass.output.uniforms.opacity).toBe(pass.copyUniforms.opacity);
        expect(pass.output.material.defines).toHaveProperty('SRGB_TRANSFER');
        pass.dispose();
    });

    it('draws to the screen once when last, without first copying its input there', () => {
        const pass = new UnrealBloomOutputPass(size, 1, 0.5, 0.8);
        const renderer = recordingRenderer();
        pass.renderToScreen = true;
        pass.render(renderer, new WebGLRenderTarget(64, 64), new WebGLRenderTarget(64, 64), 1 / 60, false);

        const onScreen = renderer.draws.filter((draw) => draw.target === null && draw.material.visible);
        expect(onScreen).toEqual([{ target: null, material: pass.output.material }]);
        expect(pass.renderToScreen).toBe(true);
        pass.dispose();
    });

    it('frees its output pass with the bloom', () => {
        const pass = new UnrealBloomOutputPass(size, 1, 0.5, 0.8);
        let freed = false;
        pass.output.material.addEventListener('dispose', () => { freed = true; });
        pass.dispose();
        expect(freed).toBe(true);
    });
});
