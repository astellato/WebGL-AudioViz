/*
    run.mjs - the scene bench: times scenes on this machine's GPU, and checks
    that a change leaves their frames alone.

    It serves bench.html with Vite (on localhost only) and runs each scene in
    headless Chrome on the real GPU, with the same synthetic music, timestep and
    randomness every run. GPU time comes from timer queries, so it is what the
    GPU spent on the frame, not a frame rate.

        npm run bench -- --scenes blob,sunset-drive --base main
        npm run bench -- --scenes christmas-hearth --frames 7620    (the whole tour)
        npm run bench -- --scenes blob --base main --shots 60,240,480
        npm run bench -- --scenes tunnel --profile passes           (or draws)

    --base <ref>       also run the scenes as they are at a git ref, alternating
                       with the working tree, and print the change.
    --shots a,b,c      capture those frames (counted from the first) instead of
                       timing; with --base, pixel-diff each pair. The PNGs, and
                       amplified diff images, land in tools/scenebench/.cache/shots.
    --scenes a,b       scene ids (default: all). --variant 0,2 (default 0).
    --width --height --dpr --mobile        the screen the scene thinks it has.
    --frames 600 --warmup 120 --repeat n   frames timed, frames first run untimed, runs each.
    --profile passes|draws [--top 12]      time each composer pass or draw call.
    --out file.json    write every result.
    --angle gl-egl|vulkan|swiftshader      Chrome's GL backend (default gl-egl).
    --browser path     a Chrome executable, if Playwright's own is not installed.

    Needs Playwright: from the project if installed, else from the npx cache
    (`npx playwright --version` puts it there). Timings only mean something when
    the renderer line names a real GPU, not SwiftShader.

    Copyright © 2021 Anthony Stellato
*/

import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cache = path.join(here, '.cache');
const SCENES = ['blob', 'fairydust', 'tunnel', 'lightfall', 'particles', 'butterchurn',
    'witness-vault', 'sunset-drive', 'christmas-hearth', 'polyworld', 'rect-groove',
    'worlds-end'];

function parseArgs(argv) {
    const options = {};
    for (let i = 0; i < argv.length; i++) {
        if (!argv[i].startsWith('--')) throw new Error(`unexpected argument ${argv[i]}`);
        const name = argv[i].slice(2), next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) options[name] = true;
        else { options[name] = next; i++; }
    }
    return options;
}

async function loadChromium() {
    for (const name of ['playwright', 'playwright-core']) {
        try { return (await import(name)).chromium; } catch { /* not in the project */ }
    }
    // Where `npx playwright ...` leaves it: the newest copy in the npx cache.
    const npx = path.join(os.homedir(), '.npm', '_npx');
    const found = fs.existsSync(npx) ? fs.readdirSync(npx)
        .map((dir) => path.join(npx, dir, 'node_modules', 'playwright'))
        .filter((dir) => fs.existsSync(path.join(dir, 'package.json')))
        .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs) : [];
    if (found.length) return createRequire(import.meta.url)(found[0]).chromium;
    throw new Error('Playwright not found. Run `npx playwright --version` once to cache it ' +
        '(or `npm install --no-save playwright`); `npx playwright install chromium` if there is no Chrome either.');
}

async function launch(chromium, options) {
    const angle = options.angle || 'gl-egl';
    const args = ['--headless=new', `--use-angle=${angle}`, '--ignore-gpu-blocklist', '--ignore-certificate-errors',
        '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding'];
    if (angle === 'swiftshader') args.push('--enable-unsafe-swiftshader');
    const tries = options.browser ? [{ executablePath: options.browser }] : [{}, { channel: 'chrome' }];
    let failure;
    for (const extra of tries) {
        try { return await chromium.launch({ headless: true, args, ...extra }); } catch (error) { failure = error; }
    }
    throw failure;
}

// The scripts folder as it is at a git ref, extracted once per commit.
function checkout(ref) {
    const sha = execFileSync('git', ['rev-parse', '--short', `${ref}^{commit}`], { cwd: repo, encoding: 'utf8' }).trim();
    const dir = path.join(cache, `base-${sha}`);
    if (!fs.existsSync(path.join(dir, 'scripts'))) {
        fs.mkdirSync(dir, { recursive: true });
        const tar = execFileSync('git', ['archive', '--format=tar', sha, 'scripts'], { cwd: repo, maxBuffer: 1 << 28 });
        execFileSync('tar', ['-x', '-C', dir], { input: tar });
    }
    return { label: `${ref}@${sha}`, root: `./.cache/base-${sha}/scripts` };
}

async function runScene(browser, url, view, settings) {
    const context = await browser.newContext({
        viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.dpr, ignoreHTTPSErrors: true,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    try {
        await page.goto(url);
        await page.waitForFunction(() => window.benchReady === true, null, { timeout: 60000 });
        if (!await page.evaluate(() => window.__uuidIsolated)) {
            errors.push('three\'s UUIDs draw from the scenes\' random stream: frames may differ between runs');
        }
        const result = await page.evaluate((o) => window.bench(o), { ...view, ...settings });
        result.errors = errors;
        return result;
    } finally {
        await context.close();
    }
}

// Largest and mean channel difference (0-255) and the share of pixels off by
// more than 2 and 8 levels, plus an amplified difference image.
async function diffImages(page, a, b) {
    return page.evaluate(async ([a, b]) => {
        const load = async (url) => {
            const bitmap = await createImageBitmap(await (await fetch(url)).blob());
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const g = canvas.getContext('2d');
            g.drawImage(bitmap, 0, 0);
            return g.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const [x, y] = await Promise.all([load(a), load(b)]);
        if (x.width !== y.width || x.height !== y.height) return { error: 'sizes differ' };
        const heat = new ImageData(x.width, x.height);
        let max = 0, sum = 0, changed = 0, over2 = 0, over8 = 0;
        for (let i = 0; i < x.data.length; i += 4) {
            let most = 0;
            for (let c = 0; c < 3; c++) {
                const d = Math.abs(x.data[i + c] - y.data[i + c]);
                sum += d;
                most = Math.max(most, d);
            }
            max = Math.max(max, most);
            if (most > 0) changed++;
            if (most > 2) over2++;
            if (most > 8) over8++;
            heat.data[i] = heat.data[i + 1] = heat.data[i + 2] = Math.min(255, most * 16);
            heat.data[i + 3] = 255;
        }
        const canvas = new OffscreenCanvas(x.width, x.height);
        canvas.getContext('2d').putImageData(heat, 0, 0);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        const heatUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(blob);
        });
        const pixels = x.width * x.height;
        return { max, mean: sum / (pixels * 3), changed, over2: over2 / pixels, over8: over8 / pixels, heatUrl };
    }, [a, b]);
}

const fmt = (value, digits = 3) => (value === undefined || value === null ? '-' : value.toFixed(digits));
const slug = (text) => text.replace(/[^\w.-]+/g, '_');

function describe(label, result) {
    const g = result.gpuMs, c = result.cpuMs, u = result.updateMs, f = result.perFrame;
    return `${label.padEnd(22)} ${result.scene} v${result.variant} ${result.drawingBuffer.join('x')}${result.mobile ? ' mobile' : ''}: ` +
        `gpu ${fmt(g?.median)} ms (mean ${fmt(g?.mean)}, p90 ${fmt(g?.p90)}) | cpu ${fmt(c?.median)} ms (update ${fmt(u?.median)}) | ` +
        `${f.calls.toFixed(0)} draws, ${f.triangles.toFixed(0)} tris, ${f.points.toFixed(0)} points, ${f.lines.toFixed(0)} lines` +
        (result.disjoint ? ` | ${result.disjoint} disjoint` : '');
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    const scenes = options.scenes ? String(options.scenes).split(',') : SCENES;
    const variants = String(options.variant ?? '0').split(',').map(Number);
    const view = {
        width: Number(options.width) || 1920, height: Number(options.height) || 1080,
        dpr: Number(options.dpr) || 1, mobile: !!options.mobile,
    };
    const shots = options.shots ? String(options.shots).split(',').map(Number) : [];
    const roots = [{ label: 'working tree', root: '../../scripts' }];
    if (options.base) roots.unshift(checkout(String(options.base)));
    const repeat = Number(options.repeat) || (roots.length > 1 && !shots.length ? 2 : 1);
    const settings = shots.length
        ? { warmup: 0, frames: Math.max(...shots) + 1, shots }
        : {
            warmup: options.warmup !== undefined ? Number(options.warmup) : 120,
            frames: options.frames !== undefined ? Number(options.frames) : 600,
            profile: options.profile || null,
        };

    const chromium = await loadChromium();
    const server = await createServer({
        configFile: path.join(repo, 'vite.config.js'),
        root: repo,
        logLevel: 'error',
        server: {
            host: 'localhost', port: 5199, strictPort: false, hmr: false,
            // Cross-origin isolated, so performance.now() resolves microseconds.
            headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
        },
    });
    await server.listen();
    const url = new URL('tools/scenebench/bench.html', server.resolvedUrls.local[0]).href;
    const browser = await launch(chromium, options);
    const results = [];
    try {
        let warned = false;
        for (const scene of scenes) {
            for (const variant of variants) {
                const runs = new Map(roots.map(({ label }) => [label, []]));
                for (let r = 0; r < repeat; r++) {
                    for (const { label, root } of roots) {
                        const result = await runScene(browser, url, view, { ...settings, root, scene, variant });
                        result.label = label;
                        if (!warned && /swiftshader/i.test(result.renderer)) {
                            console.warn(`Rendering on ${result.renderer}: the GPU times below say nothing about a real GPU.`);
                        }
                        warned = true;
                        if (!shots.length) console.log(describe(label, result));
                        for (const error of result.errors.slice(0, 4)) console.log(`    ${error}`);
                        for (const p of result.parts.slice(0, Number(options.top) || 12)) {
                            console.log(`    ${fmt(p.msPerFrame, 4)} ms  x${p.drawsPerFrame.toFixed(2)}  ` +
                                `${p.trianglesPerFrame ? p.trianglesPerFrame.toFixed(0) + ' tris  ' : ''}${p.key}`);
                        }
                        runs.get(label).push(result);
                        results.push(result);
                    }
                }
                if (shots.length) {
                    const dir = path.join(cache, 'shots');
                    fs.mkdirSync(dir, { recursive: true });
                    const files = roots.map(({ label }) => {
                        const captures = runs.get(label)[0].captures;
                        return shots.map((frame) => {
                            const file = path.join(dir, `${slug(label)}-${scene}-v${variant}-f${frame}.png`);
                            fs.writeFileSync(file, Buffer.from(captures[frame].split(',')[1], 'base64'));
                            return { file, url: captures[frame] };
                        });
                    });
                    console.log(`${scene} v${variant}: frames ${shots.join(', ')} in ${path.relative(repo, dir)}`);
                    if (roots.length > 1) {
                        const page = await browser.newPage();
                        for (let i = 0; i < shots.length; i++) {
                            const d = await diffImages(page, files[0][i].url, files[1][i].url);
                            if (d.error) { console.log(`    frame ${shots[i]}: ${d.error}`); continue; }
                            fs.writeFileSync(path.join(dir, `diff-${scene}-v${variant}-f${shots[i]}.png`),
                                Buffer.from(d.heatUrl.split(',')[1], 'base64'));
                            console.log(`    frame ${String(shots[i]).padStart(5)}: ${d.changed ? `${d.changed} pixels differ, ` +
                                `largest by ${d.max}/255, mean ${fmt(d.mean, 4)}, >2: ${fmt(100 * d.over2)}%, >8: ${fmt(100 * d.over8)}%` : 'identical'}`);
                        }
                        await page.close();
                    }
                } else if (roots.length > 1) {
                    const median = (label) => {
                        const values = runs.get(label).map((r) => r.gpuMs?.median).filter((v) => v !== undefined);
                        return values.length ? values.reduce((s, v) => s + v, 0) / values.length : NaN;
                    };
                    const before = median(roots[0].label), after = median(roots[1].label);
                    console.log(`  => ${scene} v${variant}: gpu ${fmt(before)} -> ${fmt(after)} ms ` +
                        `(${after <= before ? '' : '+'}${fmt(100 * (after - before) / before, 1)}%)`);
                }
            }
        }
    } finally {
        await browser.close();
        await server.close();
    }
    if (options.out) {
        fs.writeFileSync(String(options.out), JSON.stringify(results.map(({ captures, ...rest }) => rest), null, 2));
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
