/*
    butterchurnMegabuf.js - Vite plugin that stops Butterchurn allocating
    40-80 MB of JS heap per preset change.

    Butterchurn 2.6.7 builds a fresh `new Array(1048576).fill(0)` for
    gmegabuf, the preset's megabuf and one megabuf per enabled custom shape
    and wave: up to ten per preset change, which stay until a major GC. The
    Aurral TV port measured the web view's renderer swinging between about
    225 and 420 MB on an NVIDIA Shield from this alone, and the app was
    killed for it. A Float64Array is zeroed the same way, but only the pages
    a preset writes take memory. Writes to a negative or out-of-range index
    are dropped, as in MilkDrop, where the plain array would have grown. All
    100 presets of butterchurn-presets 2.4.7 drew pixel-identical frames with
    both engines (seeded random, fixed frame time, 40 frames each).

    The patch runs on the build and on the dev server's dependency prebundle.
    It fails the build if the engine no longer contains the four allocations,
    so an upgrade cannot silently drop it.

    Copyright © 2021 Anthony Stellato
*/

const MEGABUF = /new Array\(1048576\)\.fill\(0\)/g;
const EXPECTED = 4;
// The engine files the package can resolve to (main, minified).
const ENGINE_ID = /[\\/]butterchurn[\\/]lib[\\/]butterchurn(\.min)?\.js$/;

/**
 * @param {string} code the engine source
 * @param {string} [id] its path, for the error message
 * @returns {string} the patched source
 */
function patchMegabuf(code, id = 'butterchurn') {
    const found = code.match(MEGABUF);
    const count = found ? found.length : 0;
    if (count !== EXPECTED) {
        throw new Error(`butterchurnMegabuf: expected ${EXPECTED} megabuf allocations in ${id}, found ${count}. ` +
            'Check the engine version and update tools/butterchurnMegabuf.js.');
    }
    return code.replace(MEGABUF, 'new Float64Array(1048576)');
}

function transform(code, id) {
    const path = id.split('?')[0];
    if (!ENGINE_ID.test(path)) return null;
    return { code: patchMegabuf(code, path), map: null };
}

/** For `plugins` (build) and `optimizeDeps.rolldownOptions.plugins` (dev prebundle). */
function butterchurnMegabuf() {
    return { name: 'butterchurn-megabuf', transform };
}

export { butterchurnMegabuf, patchMegabuf, ENGINE_ID };
