/*
    FairyDustScene.js - a gossamer mesh woven from dust, and the fairies lighting it.

    The mesh takes a different figure in each variant, and crumbles into dust and
    re-forms when the variant changes. Bass swells it, mids fold it, treble makes it
    glitter, and a beat rings out through it from the middle. Three fairies fly
    through, shedding dust that keeps the sound of the moment it was shed. The
    grains themselves are placed in shaders/FairyDust.js.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { AUDIO_LEVELS, FAIRY_DUST } from '../config.js';
import {
    meshVertex, trailVertex, dustFragment, skyVertex, skyFragment, dustFinish,
} from '../shaders/FairyDust.js';

const ease = (dt, seconds) => -Math.expm1(-dt / seconds);

/** Where a fairy is at a given time on the dust clock. The shader has the same path. */
function flight([x, y, z, phase], clock, target) {
    const s = clock * 2 * Math.PI / FAIRY_DUST.loop;
    const [rx, ry, rz] = FAIRY_DUST.reach;
    return target.set(
        rx * Math.sin(x * s + phase) + 0.22 * Math.sin(97 * s + phase),
        ry * Math.sin(y * s + phase * 1.7) + 0.22 * Math.sin(113 * s + phase),
        rz * Math.sin(z * s + phase * 2.3) + 0.22 * Math.sin(89 * s + phase),
    );
}

/** How fast the dust clock runs: slow motion in silence, a lurch on each beat. */
function clockRate(energy, beat) {
    const level = Math.min(1, energy / FAIRY_DUST.fullEnergy);
    return THREE.MathUtils.lerp(FAIRY_DUST.idleRate, FAIRY_DUST.fullRate, level) + FAIRY_DUST.beatRate * beat;
}

function dustGeometry(count, place) {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) place(i, positions, i * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    return geometry;
}

class FairyDustScene extends ThreeVisualizer {

    constructor(options) {
        super(options);
        this.quality = 1;
        this.frameTime = 0;
        this.frames = 0;

        this.clock = 0;
        this.rate = FAIRY_DUST.idleRate;
        this.beat = 0;
        this.swell = 0;
        this.energy = 0;
        this.orbit = 0;
        this.motion = new Float32Array(AUDIO_LEVELS);
        this.heard = new Float32Array(AUDIO_LEVELS);

        this.historyData = new Uint8Array(FAIRY_DUST.historySamples * 2 * 4);
        this.historyClock = 0;
        this.history = new THREE.DataTexture(this.historyData, FAIRY_DUST.historySamples, 2);
        this.history.minFilter = this.history.magFilter = THREE.LinearFilter;
        this.history.needsUpdate = true;

        const first = this.variants[0];
        this.variant = first;
        this.wanted = first;
        this.colors = first.colors.map((color) => new THREE.Color(color));

        this.uniforms = {
            uTime: { value: 0 },
            uClock: { value: 0 },
            uPixels: { value: 1 },
            uFocus: { value: FAIRY_DUST.cameraDistance },
            uFit: { value: new THREE.Vector2(1, 1) },
            uGain: { value: 1 },
            uBands: { value: new THREE.Vector3() },
            uEnergy: { value: 0 },
            uBeat: { value: 0 },
            uSwell: { value: 0 },
            uColors: { value: first.colors.map((color) => new THREE.Color(color)) },
            uHistory: { value: this.history },
            uHistoryShift: { value: 0 },
            uFigure: { value: first.figure },
            uFigureBefore: { value: first.figure },
            uUnrest: { value: new THREE.Vector2(first.unrest, first.unrest) },
            uExposure: { value: new THREE.Vector2(first.exposure, first.exposure) },
            uThreads: { value: [0, 1].map(() => new THREE.Vector2(...first.threads)) },
            uMorph: { value: 1 },
            uFlap: { value: 0 },
            uSpin: { value: 0 },
            uFairies: { value: FAIRY_DUST.fairies.map((f) => flight(f, 0, new THREE.Vector3())) },
            uFlights: { value: FAIRY_DUST.fairies.map((f) => new THREE.Vector4(...f)) },
        };

        this.camera.fov = FAIRY_DUST.cameraFov;
        this.onResize(options.context.width, options.context.height, options.context.pixelRatio);
    }

    configurePostProcess(handler) {
        handler.addRenderPass(this.scene, this.camera);
        handler.addUnrealBloomPass(0.24, 0.55, 0.7);
        this.finish = new ShaderPass(dustFinish);
        handler.addPass(this.finish);
    }

    build() {
        const { grains, trail } = this.tier();
        const flights = FAIRY_DUST.fairies.length;

        const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            vertexShader: skyVertex, fragmentShader: skyFragment, uniforms: this.uniforms,
            depthTest: false, depthWrite: false,
        }));

        // An even low discrepancy spread, so any number of the first grains covers the whole mesh.
        this.mesh = this.dust(meshVertex, dustGeometry(grains, (i, out, at) => {
            out[at] = (0.5 + i * 0.7548776662466927) % 1;
            out[at + 1] = (0.5 + i * 0.5698402909980532) % 1;
        }));
        // x: place in the cycle. y: which fairy. z: 1 for the fairy herself.
        const trails = this.dust(trailVertex, dustGeometry(flights * (trail + 1), (i, out, at) => {
            out[at] = Math.random();
            out[at + 1] = i % flights;
            out[at + 2] = i < flights ? 1 : 0;
        }));

        for (const layer of [sky, this.mesh, trails]) {
            layer.frustumCulled = false; // The grains are placed by the shader.
            this.scene.add(layer);
        }
        this.drawGrains();
    }

    dust(vertexShader, geometry) {
        return new THREE.Points(geometry, new THREE.ShaderMaterial({
            vertexShader, fragmentShader: dustFragment, uniforms: this.uniforms,
            transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
        }));
    }

    tier() {
        return this.context.platformMobile ? FAIRY_DUST.mobile : FAIRY_DUST.desktop;
    }

    onActivate() {
        this.frameTime = this.frames = 0;
    }

    /** The mesh only re-forms from a finished figure, so a quick second change waits its turn. */
    applyVariant(variant) {
        this.wanted = variant || this.variants[0];
        this.wanted.colors.forEach((color, i) => this.colors[i].set(color));
    }

    reform(dt) {
        const u = this.uniforms;
        u.uMorph.value = Math.min(1, u.uMorph.value + dt / FAIRY_DUST.morphSeconds);
        if (u.uMorph.value === 1 && this.variant !== this.wanted) {
            u.uFigureBefore.value = this.variant.figure;
            u.uFigure.value = this.wanted.figure;
            u.uUnrest.value.set(this.wanted.unrest, this.variant.unrest);
            u.uExposure.value.set(this.wanted.exposure, this.variant.exposure);
            u.uThreads.value[0].set(...this.wanted.threads);
            u.uThreads.value[1].set(...this.variant.threads);
            u.uMorph.value = 0;
            this.variant = this.wanted;
        }
        u.uColors.value.forEach((color, i) => color.lerp(this.colors[i], ease(dt, 0.6)));
    }

    onUpdate(audio, beats, dt) {
        const u = this.uniforms;
        for (let i = 0; i < AUDIO_LEVELS; i++) {
            this.motion[i] += (audio.getAverage(i) - this.motion[i]) * ease(dt, FAIRY_DUST.motionSeconds);
            this.heard[i] += (audio.getAverage(i) - this.heard[i]) * ease(dt, FAIRY_DUST.heardSeconds);
        }
        const m = this.motion;
        this.energy = m.reduce((sum, level) => sum + level, 0) / AUDIO_LEVELS;
        this.beat *= Math.exp(-dt / FAIRY_DUST.beatSeconds);
        // Onsets that only just clear the threshold still deserve to be seen.
        if (beats.onBeat) this.beat = Math.max(this.beat, 0.5 + 0.5 * beats.strength);
        this.swell += (this.beat - this.swell) * ease(dt, FAIRY_DUST.swellSeconds);

        u.uBands.value.set((m[0] + m[1]) / 2, (m[2] + m[3]) / 2, (m[4] + m[5]) / 2);
        u.uEnergy.value = this.energy;
        u.uSwell.value = this.swell;
        u.uBeat.value = this.finish.uniforms.uKick.value = this.beat;

        this.rate += (clockRate(this.energy, this.swell) - this.rate) * ease(dt, FAIRY_DUST.rateSeconds);
        const step = dt * this.rate;
        this.clock = (this.clock + step) % FAIRY_DUST.loop;
        u.uClock.value = this.clock;
        u.uTime.value += dt * (0.35 + 0.9 * this.energy);
        u.uFlap.value = (u.uFlap.value + step * 3.2) % (2 * Math.PI);
        u.uSpin.value = (u.uSpin.value + step * 0.14) % (2 * Math.PI);
        FAIRY_DUST.fairies.forEach((f, i) => flight(f, this.clock, u.uFairies.value[i]));

        this.recordHistory(step);
        this.reform(dt);
        this.moveCamera(dt);
        this.tuneQuality(dt);
    }

    moveCamera(dt) {
        // A sway rather than a full orbit: the flat figures are never seen edge on.
        this.orbit += dt * (0.05 + 0.16 * this.energy);
        const yaw = 0.6 * Math.sin(this.orbit);
        const pitch = 0.42 + 0.26 * Math.sin(this.orbit * 0.73);
        const distance = FAIRY_DUST.cameraDistance * (1 - 0.1 * Math.sin(this.orbit * 0.51)) - 0.14 * this.swell;
        this.uniforms.uFocus.value = distance;
        this.camera.position.set(
            distance * Math.cos(pitch) * Math.sin(yaw),
            distance * Math.sin(pitch),
            distance * Math.cos(pitch) * Math.cos(yaw),
        );
        this.camera.lookAt(0, 0, 0);
    }

    /** Push the newest levels in at the front. Timed by the dust clock, as the trails are. */
    recordHistory(step) {
        const data = this.historyData;
        const row = FAIRY_DUST.historySamples * 4;
        this.historyClock += step * FAIRY_DUST.historyRate;
        while (this.historyClock >= 1) {
            this.historyClock -= 1;
            data.copyWithin(4, 0, row - 4);
            data.copyWithin(row + 4, row, 2 * row - 4);
            for (let i = 0; i < 4; i++) data[i] = 255 * this.heard[i];
            data[row] = 255 * this.heard[4];
            data[row + 1] = 255 * this.heard[5];
            data[row + 2] = 255 * Math.min(1, 1.6 * this.swell);
            this.history.needsUpdate = true;
        }
        // One sample behind, so a new one slides into view instead of popping in.
        this.uniforms.uHistoryShift.value = (1.5 - this.historyClock) / FAIRY_DUST.historySamples;
    }

    /** A struggling GPU draws fewer grains, each a little brighter. */
    tuneQuality(dt) {
        this.frameTime += dt;
        this.frames++;
        if (this.frameTime < 1) return;
        const slow = this.frameTime / this.frames > this.tuning.slowFrameSeconds;
        this.frameTime = this.frames = 0;
        if (slow && this.quality > FAIRY_DUST.minQuality) {
            this.quality = Math.max(FAIRY_DUST.minQuality, this.quality * 0.75);
            this.drawGrains();
        }
    }

    drawGrains() {
        const count = Math.round(this.tier().grains * this.quality);
        if (this.mesh) this.mesh.geometry.setDrawRange(0, count);
        this.uniforms.uGain.value = 0.32 * FAIRY_DUST.desktop.grains / count;
    }

    onResize(width = 1, height = 1, pixelRatio = 1) {
        // Frame by the shorter side, so a portrait phone sees the whole figure.
        const side = Math.min(width, height);
        this.camera.zoom = side / height;
        this.camera.updateProjectionMatrix();

        const ratio = Math.min(pixelRatio, Math.sqrt(this.tier().pixels / (width * height)));
        this.postProcess.setSize(width, height, ratio);
        const slope = Math.tan(THREE.MathUtils.degToRad(FAIRY_DUST.cameraFov / 2));
        this.uniforms.uPixels.value = side * ratio / (2 * slope);
        this.uniforms.uFit.value.set(width / side, height / side);
    }

    onDispose() {
        this.history.dispose();
    }
}

// What a host may adjust through `context.tuning` (see ThreeVisualizer).
const tuning = { slowFrameSeconds: FAIRY_DUST.slowFrameSeconds };

const fairyDustSceneDefinition = {
    id: 'fairydust',
    name: 'Fairy Dust',
    randomStartVariant: true,
    variants: FAIRY_DUST.variants,
    tuning,
    create: (ctx) => new FairyDustScene({
        id: 'fairydust',
        name: 'Fairy Dust',
        variants: FAIRY_DUST.variants,
        renderer: ctx.renderer,
        context: ctx,
        tuning,
    }),
};

export { FairyDustScene, fairyDustSceneDefinition, flight, clockRate };
