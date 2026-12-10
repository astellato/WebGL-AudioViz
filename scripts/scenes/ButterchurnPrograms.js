/*
    ButterchurnPrograms.js - deletes the shader programs Butterchurn drops.

    Butterchurn 2.6.7 compiles a new warp and comp program for every preset it
    loads and drops the old ones without deleting them, so each preset change
    (a variant pick or a Drift step) left two programs and four shaders on the
    GPU for as long as the page lived. The ones it still holds are the current
    preset's and, while blending, the previous preset's. Found and measured in
    the Aurral TV port of this scene, where it helped get the app killed.

    Kept free of the engine import so it is unit testable.

    Copyright © 2021 Anthony Stellato
*/

function presetPrograms(renderer) {
    if (!renderer) return [];
    return [renderer.warpShader, renderer.compShader, renderer.prevWarpShader, renderer.prevCompShader]
        .map((shader) => shader && shader.shaderProgram)
        .filter(Boolean);
}

function releasePresetPrograms(renderer, before) {
    if (!renderer || !renderer.gl) return;
    const gl = renderer.gl;
    const kept = new Set(presetPrograms(renderer));
    for (const program of new Set(before)) {
        if (kept.has(program)) continue;
        for (const shader of gl.getAttachedShaders(program) || []) gl.deleteShader(shader);
        gl.deleteProgram(program);
    }
}

/**
 * Load a preset and delete the programs the engine let go of, even if the
 * load throws part-way (nothing the engine still holds is touched).
 */
function loadPresetReleasingPrograms(visualizer, preset, blendSeconds) {
    const before = presetPrograms(visualizer.renderer);
    try {
        visualizer.loadPreset(preset, blendSeconds);
    } finally {
        releasePresetPrograms(visualizer.renderer, before);
    }
}

export { loadPresetReleasingPrograms, presetPrograms, releasePresetPrograms };
