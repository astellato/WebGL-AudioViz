/*
    BlobScene.js - a lit blob that swells, lobes and ripples with the music, over
    a quiet field of stars.

    Each frequency band moves one size of wave on the surface: the bass slow
    swells, the mids lobes, the treble a fine shimmer. A beat sends a ring across.

    It is drawn once, and the one pass that puts it on the screen smooths its
    edges (FXAA). Multisampling the target instead looks the same and costs a
    phone more than the whole rest of the scene; see AGENTS.md.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { BLOB, BLOB_SHAPE } from '../config.js';
import { outputAfter } from '../OutputFusion.js';
import {
    blobVertex, blobFragment, glowVertex, glowFragment, starVertex, starFragment,
} from '../shaders/BlobShader.js';

const { waves: WAVES, ripples: RIPPLES, stars: STARS, variants } = BLOB_SHAPE;
const SURFACES = ['satin', 'pearl', 'glass'];

const ease = (seconds, dt) => -Math.expm1(-dt / seconds);

/** An evenly divided unit sphere whose triangles share their corners. */
function sphereGeometry(detail) {
    const sphere = new THREE.IcosahedronGeometry(1, detail);
    sphere.deleteAttribute('normal');
    sphere.deleteAttribute('uv');
    const shared = mergeVertices(sphere);
    sphere.dispose();
    return shared;
}

function starGeometry(places, seeds, ages) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    geometry.setAttribute('age', new THREE.Float32BufferAttribute(ages, 1));
    return geometry;
}

/**
 * The height each wave should reach for these band levels (0..1). Their sum
 * never passes BLOB_SHAPE.maxHeight, which keeps the loudest blob in view.
 */
function waveHeights(levels, out = []) {
    let total = 0;
    WAVES.forEach(({ band, rest, height }, i) => {
        out[i] = rest + height * levels[band];
        total += out[i];
    });
    const scale = Math.min(1, BLOB_SHAPE.maxHeight / total);
    for (let i = 0; i < out.length; i++) out[i] *= scale;
    return out;
}

class BlobScene extends ThreeVisualizer {

    constructor(options) {
        super({ ...options, usePostProcess: false });
        this.uniforms = {
            radius: { value: BLOB_SHAPE.radius },
            bend: { value: BLOB_SHAPE.bend },
            bendPhase: { value: new THREE.Vector3(0, 2, 4) },
            waves: { value: WAVES.map(({ direction, frequency }, i) => {
                const { x, y, z } = new THREE.Vector3(...direction).setLength(frequency);
                return new THREE.Vector4(x, y, z, i * 1.7);
            }) },
            heights: { value: WAVES.map(({ rest }) => rest) },
            ripples: { value: Array.from({ length: RIPPLES.count }, () => new THREE.Vector4(0, 1, 0, 0)) },
            ripplePower: { value: new Array(RIPPLES.count).fill(0) },
            surface: { value: 0 },
            low: { value: new THREE.Color() },
            mid: { value: new THREE.Color() },
            high: { value: new THREE.Color() },
            rim: { value: new THREE.Color() },
            shift: { value: 0 },
            glow: { value: 0 },
            travel: { value: 0 },
            trail: { value: 0 },
            turn: { value: 0 },
            twist: { value: 0 },
            sparkle: { value: 0 },
            pixels: { value: 1 },
        };
        this.time = 0;
        this.strength = 0;
        this.levels = new Array(6).fill(0);
        this.targets = [];
        this.nextRipple = 0;
        this.sinceRipple = Infinity;

        // Stored as sRGB: eight bits are then enough, at half the bandwidth of
        // the composer's half float buffers.
        this.target = new THREE.WebGLRenderTarget(1, 1, {
            colorSpace: THREE.SRGBColorSpace,
        });
        const { vertexShader, fragmentShader } = outputAfter(FXAAShader);
        this.screen = new FullScreenQuad(new THREE.ShaderMaterial({
            vertexShader, fragmentShader,
            uniforms: { tDiffuse: { value: this.target.texture }, resolution: { value: new THREE.Vector2(1, 1) } },
            depthTest: false, depthWrite: false,
        }));

        this.applyVariant(this.variants[0]);
        this.onResize(this.context.width, this.context.height, this.context.pixelRatio);
    }

    build() {
        const { uniforms } = this;

        this.sphereMesh = new THREE.Mesh(sphereGeometry(BLOB_SHAPE.detail), new THREE.ShaderMaterial({
            vertexShader: blobVertex, fragmentShader: blobFragment, uniforms,
            defines: {
                WAVES: WAVES.length, RIPPLES: RIPPLES.count, RIPPLE_WIDTH: RIPPLES.width.toFixed(3),
                PEARL: SURFACES.indexOf('pearl'), GLASS: SURFACES.indexOf('glass'),
            },
        }));

        // Drawn after the blob, so the depth test skips what it hides.
        const behind = { uniforms, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
        const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.ShaderMaterial({
            ...behind, vertexShader: glowVertex, fragmentShader: glowFragment,
        }));
        glow.position.z = -BLOB_SHAPE.glow.behind;
        glow.scale.setScalar(BLOB_SHAPE.glow.radius);

        const heads = [], headSeeds = [], ends = [], endSeeds = [], ages = [];
        for (let i = 0; i < STARS.count; i++) {
            // A round field, so turning it never brings an empty corner into view.
            const angle = Math.random() * Math.PI * 2, out = Math.sqrt(Math.random()) * STARS.radius;
            const place = [out * Math.cos(angle), out * Math.sin(angle), Math.random() * STARS.depth];
            const seed = Math.random() ** 2;
            heads.push(...place);
            headSeeds.push(seed);
            for (let j = 0; j < STARS.trail.segments; j++) {
                ends.push(...place, ...place);
                endSeeds.push(seed, seed);
                ages.push(j / STARS.trail.segments, (j + 1) / STARS.trail.segments);
            }
        }
        const starMaterial = (defines) => new THREE.ShaderMaterial({
            ...behind, vertexShader: starVertex, fragmentShader: starFragment,
            defines: { STAR_DEPTH: STARS.depth.toFixed(1), ...defines },
        });
        const stars = new THREE.Points(starGeometry(heads, headSeeds, new Array(STARS.count).fill(0)), starMaterial());
        // Each trail is a line back along its star's path, so nothing else smears.
        this.trails = new THREE.LineSegments(starGeometry(ends, endSeeds, ages),
            starMaterial({ TRAIL: STARS.trail.light.toFixed(2), TRAIL_FADE: STARS.trail.fade.toFixed(2) }));

        for (const layer of [this.sphereMesh, glow, this.trails, stars]) {
            layer.frustumCulled = false; // The shaders move them.
            this.scene.add(layer);
        }
    }

    applyVariant(variant) {
        for (const name of ['low', 'mid', 'high', 'rim']) this.uniforms[name].value.set(variant[name]);
        this.uniforms.surface.value = SURFACES.indexOf(variant.surface);
    }

    onUpdate(audio, beats, dt) {
        const { uniforms: u, levels, targets } = this;
        const sensitivity = this.tuning.audioSensitivity;
        const level = audio.getRelativeTotal() * sensitivity;
        const follow = ease(BLOB_SHAPE.responseSeconds, dt);
        this.time += dt;
        // The overall level jumps from frame to frame: ease it before it sets a speed.
        this.strength += (level - this.strength) * ease(BLOB_SHAPE.strengthSeconds, dt);

        for (let i = 0; i < levels.length; i++) levels[i] = audio.getAverage(i) * sensitivity;
        waveHeights(levels, targets);
        WAVES.forEach(({ band, speed }, i) => {
            u.heights.value[i] += (targets[i] - u.heights.value[i]) * follow;
            u.waves.value[i].w = (u.waves.value[i].w + dt * speed * (.35 + levels[band])) % (Math.PI * 2);
        });
        const phase = u.bendPhase.value;
        phase.set((this.time * .31) % (Math.PI * 2), (2 + this.time * .23) % (Math.PI * 2), (4 + this.time * .19) % (Math.PI * 2));

        this.updateRipples(beats, sensitivity, dt);

        u.radius.value += (BLOB_SHAPE.radius * (1 + BLOB_SHAPE.swell * Math.min(1, level)) - u.radius.value) * follow;
        u.glow.value += (Math.min(1, levels[0]) - u.glow.value) * follow;
        u.shift.value = .18 * Math.sin(this.time * .21);
        u.sparkle.value = .5 * levels[5];
        const starSpeed = STARS.idleSpeed + STARS.speed * this.strength;
        u.travel.value = (u.travel.value + dt * starSpeed) % STARS.depth;
        // Squared, because most music sits near full level: it sets loud passages apart.
        const turnSpeed = STARS.turnSpeed * this.strength ** 2;
        u.turn.value = (u.turn.value + dt * turnSpeed) % (Math.PI * 2);
        // A trail covers the last moments of both motions.
        const settle = ease(STARS.trail.easeSeconds, dt);
        u.trail.value += (starSpeed * STARS.trail.seconds - u.trail.value) * settle;
        u.twist.value += (turnSpeed * STARS.trail.seconds - u.twist.value) * settle;
        this.sphereMesh.rotation.y = (this.sphereMesh.rotation.y + dt * (.1 + .6 * this.strength)) % (Math.PI * 2);
    }

    updateRipples(beats, sensitivity, dt) {
        const ripples = this.uniforms.ripples.value, power = this.uniforms.ripplePower.value;
        for (let i = 0; i < ripples.length; i++) {
            ripples[i].w += dt * RIPPLES.speed;
            power[i] *= Math.exp(-dt / RIPPLES.fadeSeconds);
        }
        this.sinceRipple += dt;
        if (!beats.onBeat || this.sinceRipple < RIPPLES.interval) return;
        const turn = this.time * 1.9, y = .6 * Math.sin(this.time * 1.3), flat = Math.sqrt(1 - y * y);
        // It starts just short of the surface, so it rises instead of popping up.
        ripples[this.nextRipple].set(flat * Math.sin(turn), y, flat * Math.cos(turn), -2 * RIPPLES.width);
        power[this.nextRipple] = RIPPLES.height * Math.min(1, beats.strength * sensitivity);
        this.nextRipple = (this.nextRipple + 1) % ripples.length;
        this.sinceRipple = 0;
    }

    render() {
        const { renderer } = this;
        renderer.setRenderTarget(this.target);
        renderer.render(this.scene, this.camera);
        renderer.setRenderTarget(null);
        this.screen.render(renderer);
    }

    onResize(width = 1, height = 1, pixelRatio = 1) {
        const across = Math.max(1, Math.floor(width * pixelRatio)), down = Math.max(1, Math.floor(height * pixelRatio));
        this.target.setSize(across, down);
        this.screen.material.uniforms.resolution.value.set(1 / across, 1 / down);
        // Step back on a portrait phone so the lobes stay in the picture.
        this.camera.zoom = Math.min(1, width / height * 1.05);
        this.camera.updateProjectionMatrix();
        this.uniforms.pixels.value = pixelRatio * Math.max(1, Math.min(width, height) / 720);
    }

    onDispose() {
        this.target.dispose();
        this.screen.material.dispose();
        this.screen.dispose();
    }
}

const blobSceneDefinition = {
    id: 'blob',
    name: 'Blob',
    randomStartVariant: true,
    variants,
    tuning: BLOB,
    create: (ctx) => new BlobScene({
        id: 'blob',
        name: 'Blob',
        variants,
        renderer: ctx.renderer,
        context: ctx,
        tuning: BLOB,
    }),
};

export { BlobScene, blobSceneDefinition, waveHeights };
