/*
    OutputFusion.js - do OutputPass's work inside a pass the chain already has.

    OutputPass is a full screen pass that only tone maps and converts to the
    output colour space: a whole read and write of the screen, which is what
    weaker GPUs (the TV) are short of. Where the pass before it works one
    pixel at a time, that pass can do the conversion as well, and the picture
    stays the same:

    - outputAfter() ends a shader with the conversion three gives every
      ShaderMaterial drawn to the screen, so the pass must stay last;
    - UnrealBloomOutputPass ends the bloom in an OutputPass that adds the
      bloom to its input the way the stock pass's blend does, so it converts
      wherever it sits in the chain, like OutputPass.

    A pass that samples its input between pixels (FXAA, a chromatic split)
    cannot take the conversion over: it would blend before converting instead
    of after, which brightens fringes measurably.

    Copyright © 2021 Anthony Stellato
*/

import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';

/** A copy of the shader that ends main() with OutputPass's conversion of gl_FragColor. */
function outputAfter(shader) {
    const source = shader.fragmentShader;
    const main = source.indexOf('void main');
    let end = -1;
    for (let i = source.indexOf('{', main), depth = 0; main >= 0 && i >= 0 && i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) { end = i; break; }
    }
    if (end < 0) throw new Error(`outputAfter: no main() in ${shader.name || 'the shader'}`);
    const fragmentShader = source.slice(0, end) +
        '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n' + source.slice(end);
    return { ...shader, fragmentShader };
}

// OutputShader's own lines, and what they become once it adds the bloom. The
// stock blend adds opacity * bloom with ONE, ONE (premultiplied additive).
const INPUT = 'uniform sampler2D tDiffuse;';
const READ = 'gl_FragColor = texture2D( tDiffuse, vUv );';
const BLOOM_INPUT = 'uniform sampler2D tDiffuse;\nuniform sampler2D tBloom;\nuniform float opacity;';
const BLOOM_READ = 'gl_FragColor = texture2D( tDiffuse, vUv ) + opacity * texture2D( tBloom, vUv );';

function bloomOutputShader(source) {
    if (!source.includes(INPUT) || !source.includes(READ)) {
        throw new Error('UnrealBloomOutputPass: OutputShader no longer reads its input as it did in three r186');
    }
    return source.replace(INPUT, BLOOM_INPUT).replace(READ, BLOOM_READ);
}

/**
 * UnrealBloomPass followed by OutputPass, in one fewer full screen pass. The
 * stock pass ends by blending its bloom over its input, in place; that draw
 * now draws nothing (its material is hidden), and an OutputPass adds the
 * bloom as it reads the input, writing the other buffer. Same picture, but
 * for the half float rounding of the sum before its conversion.
 */
class UnrealBloomOutputPass extends UnrealBloomPass {
    constructor(resolution, strength, radius, threshold) {
        super(resolution, strength, radius, threshold);
        this.blendMaterial.visible = false;
        this.needsSwap = true;
        this.output = new OutputPass();
        this.output.uniforms.tBloom = { value: null };
        this.output.uniforms.opacity = this.copyUniforms.opacity;
        this.output.material.fragmentShader = bloomOutputShader(OutputShader.fragmentShader);
    }

    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
        // Drawing to the screen, the stock pass would first copy its input there.
        const toScreen = this.renderToScreen;
        this.renderToScreen = false;
        super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
        this.renderToScreen = toScreen;
        this.output.renderToScreen = toScreen;
        this.output.uniforms.tBloom.value = this.renderTargetsHorizontal[0].texture;
        this.output.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    }

    dispose() {
        super.dispose();
        this.output.dispose();
    }
}

export { outputAfter, bloomOutputShader, UnrealBloomOutputPass };
