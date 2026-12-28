/*
    bench.js - runs one scene in the bench page and reports what it cost.

    The scene gets the same synthetic music (signals.js), a fixed timestep and
    seeded randomness (bench.html) every run, so a run is repeatable: frames can
    be timed against each other and pixel-diffed. GPU time comes from
    EXT_disjoint_timer_query_webgl2, per frame, per composer pass or per draw
    call. run.mjs drives it; see there for how to use the bench.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { FakeAudio, summarize } from './signals.js';

const yieldTask = () => new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
});
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/**
 * @param {{
 *   root?: string, scene: string, variant?: number, width?: number, height?: number,
 *   dpr?: number, mobile?: boolean, warmup?: number, frames?: number, dt?: number,
 *   shots?: number[], pace?: 'task'|'raf', profile?: 'passes'|'draws', tuning?: object,
 * }} options `root` is the scripts folder to load the scene from, relative to this page.
 */
async function bench(options) {
    const {
        root = '../../scripts', scene: id, variant = 0,
        width = 1920, height = 1080, dpr = 1, mobile = false,
        warmup = 120, frames = 600, dt = 1 / 60,
        shots = [], pace = 'task', profile = null, tuning,
    } = options;
    const shotSet = new Set(shots);

    // A --base ref may predate the shelf.
    const { SCENE_DEFINITIONS, SHELVED_DEFINITIONS = [] } = await import(/* @vite-ignore */ `${root}/scenes/index.js`);
    const def = [...SCENE_DEFINITIONS, ...SHELVED_DEFINITIONS].find((d) => d.id === id);
    if (!def) throw new Error(`no scene ${id} in ${root}`);

    const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: shotSet.size > 0 });
    renderer.setClearColor(0x000000);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    document.getElementById('container').appendChild(renderer.domElement);
    // Count every draw of the frame, not just the composer's last pass.
    renderer.info.autoReset = false;

    let audioContext = null, audioNode = null;
    if (id === 'butterchurn') {
        audioContext = new AudioContext();
        const tone = audioContext.createOscillator();
        audioNode = audioContext.createGain();
        tone.connect(audioNode);
        tone.start();
    }

    // Textures load through the default manager: wait for them before timing.
    let loading = false;
    const loaded = new Promise((resolve) => {
        THREE.DefaultLoadingManager.onStart = () => { loading = true; };
        THREE.DefaultLoadingManager.onLoad = () => resolve();
    });

    const ctx = {
        renderer, width, height, pixelRatio: dpr, platformMobile: mobile, audioContext, audioNode,
        ...(tuning ? { tuning } : {}),
    };
    const buildStart = performance.now();
    const scene = def.create(ctx);
    scene.activate();
    if (scene.resize) scene.resize(width, height, dpr);
    if (scene.setVariant) scene.setVariant(variant);
    const buildMs = performance.now() - buildStart;

    if (loading) await Promise.race([loaded, new Promise((r) => setTimeout(r, 20000))]);
    if (id === 'butterchurn') {
        for (let i = 0; i < 400 && !scene.visualizer; i++) await new Promise((r) => setTimeout(r, 25));
        if (scene.resize) scene.resize(width, height, dpr);
        scene.setVariant(variant);
    }

    // The composer keeps its own clock (the film grain's time): pin it to dt.
    const composer = scene.postProcess && scene.postProcess.composer;
    if (composer && composer.timer) {
        composer.timer.update = () => composer.timer;
        composer.timer.getDelta = () => dt;
    }

    // Separate the scene's own per-frame work from the render submission.
    let updateMs = 0;
    if (typeof scene.onUpdate === 'function') {
        const original = scene.onUpdate.bind(scene);
        scene.onUpdate = (...args) => {
            const t0 = performance.now();
            original(...args);
            updateMs += performance.now() - t0;
        };
    }

    const visualizerGl = scene.visualizer && scene.visualizer.renderer && scene.visualizer.renderer.gl;
    const gl = visualizerGl || renderer.getContext();
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const pending = [];
    const gpu = [], cpu = [], cpuUpdate = [];
    const counts = { calls: 0, triangles: 0, points: 0, lines: 0, frames: 0 };
    const captures = {};
    let disjoint = 0;

    // Profiling times each composer pass or each draw call instead of the whole
    // frame (timer queries cannot nest), and counts each draw's triangles.
    const parts = new Map();
    const partPending = [];
    let profiling = false;
    const timePart = (key, run) => {
        if (!profiling) return run();
        const query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        const value = run();
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        partPending.push([key, query]);
        return value;
    };
    const part = (key) => {
        if (!parts.has(key)) parts.set(key, { ms: 0, count: 0, triangles: 0 });
        return parts.get(key);
    };
    if (profile === 'passes' && composer) {
        composer.passes.forEach((pass, i) => {
            const original = pass.render.bind(pass);
            const key = `${i}:${pass.constructor.name}`;
            pass.render = (...args) => timePart(key, () => original(...args));
        });
    } else if (profile === 'draws') {
        const original = renderer.renderBufferDirect.bind(renderer);
        const names = new Map();
        renderer.renderBufferDirect = (camera, sc, geometry, material, object, group) => {
            let key = names.get(object);
            if (key === undefined) {
                const count = geometry.index ? geometry.index.count : geometry.attributes.position.count;
                key = `${object.name || object.type}|${material.type}${material.name ? ':' + material.name : ''}|` +
                    `${geometry.type}(${count})${object.isInstancedMesh ? ' x' + object.instanceMatrix.count : ''}`;
                names.set(object, key);
            }
            const before = renderer.info.render.triangles;
            const value = timePart(key, () => original(camera, sc, geometry, material, object, group));
            if (profiling) part(key).triangles += renderer.info.render.triangles - before;
            return value;
        };
    }

    const poll = () => {
        while (pending.length) {
            const query = pending[0];
            if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
            pending.shift();
            const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
            if (gl.getParameter(timer.GPU_DISJOINT_EXT)) disjoint++;
            else gpu.push(ns / 1e6);
            gl.deleteQuery(query);
        }
        while (partPending.length) {
            const [key, query] = partPending[0];
            if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
            partPending.shift();
            const entry = part(key);
            entry.ms += gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
            entry.count++;
            gl.deleteQuery(query);
        }
    };

    const audio = new FakeAudio();
    for (let f = 0; f < warmup + frames; f++) {
        audio.step(dt);
        renderer.info.reset();
        const measured = f >= warmup;
        profiling = measured && !!profile && !!timer;
        let query = null;
        if (measured && timer && !profile) {
            query = gl.createQuery();
            gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        }
        updateMs = 0;
        const t0 = performance.now();
        scene.update(audio, audio.getBeat(), dt);
        const t1 = performance.now();
        if (query) {
            gl.endQuery(timer.TIME_ELAPSED_EXT);
            pending.push(query);
        }
        if (query || profiling) gl.flush();
        if (measured) {
            cpu.push(t1 - t0);
            cpuUpdate.push(updateMs);
            const r = renderer.info.render;
            counts.calls += r.calls;
            counts.triangles += r.triangles;
            counts.points += r.points;
            counts.lines += r.lines;
            counts.frames++;
        }
        if (shotSet.has(f)) captures[f] = (scene.canvas || renderer.domElement).toDataURL('image/png');
        poll();
        if (pace === 'raf') await nextFrame();
        else await yieldTask();
    }
    profiling = false;
    for (let i = 0; i < 600 && (pending.length || partPending.length); i++) {
        await new Promise((r) => setTimeout(r, 5));
        poll();
    }

    const per = (n) => (counts.frames ? n / counts.frames : 0);
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
        scene: id, variant, root, width, height, dpr, mobile, frames, warmup,
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        timer: !!timer, disjoint, buildMs,
        gpuMs: summarize(gpu), cpuMs: summarize(cpu), updateMs: summarize(cpuUpdate),
        perFrame: { calls: per(counts.calls), triangles: per(counts.triangles), points: per(counts.points), lines: per(counts.lines) },
        programs: renderer.info.programs ? renderer.info.programs.length : null,
        memory: { ...renderer.info.memory },
        parts: [...parts.entries()]
            .map(([key, { ms, count, triangles }]) => ({
                key, msPerFrame: per(ms), drawsPerFrame: per(count), trianglesPerFrame: per(triangles),
            }))
            .sort((a, b) => b.msPerFrame - a.msPerFrame),
        captures,
    };
}

// Self check: three's UUIDs must not draw from the scenes' random stream.
{
    const before = window.__randomCalls;
    THREE.MathUtils.generateUUID();
    window.__uuidIsolated = window.__randomCalls === before;
}
window.bench = bench;
window.benchReady = true;
