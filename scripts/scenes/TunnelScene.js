/*
    TunnelScene.js - a flight down a psychedelic fractal pipe.

    The detected tempo sets the speed: one stride of the pipe, arch to arch, per
    beat. Each frequency band has its own job on the wall (swell, lattice, petals,
    color, veins, glints), and levels are kept as a short history so they run down
    the pipe as waves. The pipe itself is drawn in shaders/FractalTunnel.js.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { AUDIO_LEVELS, TUNNEL } from '../config.js';
import { tunnelVertex, tunnelFragment, tunnelFinish } from '../shaders/FractalTunnel.js';

const ease = (dt, seconds) => -Math.expm1(-dt / seconds);

/** Center of the pipe at distance z. The shader builds the same sum from config. */
function bend(z, target) {
    const sum = (terms) => terms.reduce(
        (total, [cycles, amplitude]) => total + amplitude * Math.sin(z * cycles * 2 * Math.PI / TUNNEL.loop), 0);
    return target.set(sum(TUNNEL.bendX), sum(TUNNEL.bendY), z);
}

/** Cruising speed in units per second: one stride per beat, easing to a near stop in silence. */
function flightSpeed(bpm, energy, stride) {
    const tempo = bpm > 0 ? bpm : TUNNEL.restingBpm;
    return stride * tempo / 60 * THREE.MathUtils.lerp(TUNNEL.idleFlow, 1, Math.min(1, energy / TUNNEL.fullFlow));
}

class TunnelScene extends ThreeVisualizer {

    constructor(options) {
        super(options);
        this.quality = 1;
        this.frameTime = 0;
        this.frames = 0;

        this.travel = 0;
        this.speed = 0;
        this.beat = 0;
        this.energy = 0;
        this.roll = 0;
        this.morph = 0;
        this.motion = new Float32Array(AUDIO_LEVELS);

        this.historyData = new Uint8Array(TUNNEL.historySamples * 2 * 4);
        this.historyClock = 0;
        this.history = new THREE.DataTexture(this.historyData, TUNNEL.historySamples, 2);
        this.history.minFilter = this.history.magFilter = THREE.LinearFilter;
        this.history.needsUpdate = true;

        this.uniforms = {
            uFit: { value: new THREE.Vector2(1, 1) },
            uView: { value: new THREE.Matrix3() },
            uEye: { value: new THREE.Vector3() },
            uTime: { value: 0 },
            uHistory: { value: this.history },
            uHistoryShift: { value: 0 },
            uEnergy: { value: 0 },
            uTwist: { value: 0 },
            uMorph: { value: 0 },
            uHue: { value: 0 },
            uZoom: { value: 0 },
            uPetals: { value: 0 },
            uPetalCount: { value: 6 },
            uSides: { value: 6 },
            uLace: { value: 1.1 },
            uGrid: { value: 1 },
            uStride: { value: 4 },
            uColors: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
        };

        this._ahead = new THREE.Vector3();
        this._x = new THREE.Vector3();
        this._y = new THREE.Vector3();
        this._z = new THREE.Vector3();
        this._up = new THREE.Vector3();

        this.applyVariant(this.variants[0]);
        this.onResize(options.context.width, options.context.height, options.context.pixelRatio);
    }

    configurePostProcess(handler) {
        handler.addRenderPass(this.scene, this.camera);
        handler.addUnrealBloomPass(0.4, 0.6, 1.0);
        this.finish = new ShaderPass(tunnelFinish);
        handler.addPass(this.finish);
    }

    build() {
        const { steps, folds } = this.tier();
        const pipe = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            vertexShader: tunnelVertex,
            fragmentShader: tunnelFragment,
            uniforms: this.uniforms,
            defines: { STEPS: steps, FOLDS: folds },
            depthTest: false,
            depthWrite: false,
        }));
        pipe.frustumCulled = false; // Drawn straight to the screen, not placed in the world.
        this.scene.add(pipe);
    }

    tier() {
        return this.context.platformMobile ? TUNNEL.mobile : TUNNEL.desktop;
    }

    onActivate() {
        this.frameTime = this.frames = 0;
    }

    applyVariant(variant) {
        const v = (variant && variant.colors) ? variant : TUNNEL.variants[0];
        const u = this.uniforms;
        this.variant = v;
        v.colors.forEach((color, i) => u.uColors.value[i].set(color));
        u.uPetalCount.value = v.petals;
        u.uSides.value = v.cells;
        u.uLace.value = v.lace;
        u.uStride.value = v.stride;
        // Near square cells at the wall, rounded so a whole number of the lattice's
        // two unit periods fits the loop.
        u.uGrid.value = 2 * Math.round(v.cells / (Math.PI * TUNNEL.radius) * TUNNEL.loop / 2) / TUNNEL.loop;
    }

    onUpdate(audio, beats, dt) {
        const u = this.uniforms;
        for (let i = 0; i < AUDIO_LEVELS; i++) {
            this.motion[i] += (audio.getAverage(i) - this.motion[i]) * ease(dt, TUNNEL.motionSeconds);
        }
        const energy = this.motion.reduce((sum, level) => sum + level, 0) / AUDIO_LEVELS;
        this.energy = energy;
        this.beat *= Math.exp(-dt / TUNNEL.surgeSeconds);
        // Onsets that only just clear the threshold still deserve to be seen.
        if (beats.onBeat) this.beat = Math.max(this.beat, 0.5 + 0.5 * beats.strength);

        this.fly(audio.getBpm(), dt);
        this.recordHistory(audio, dt);

        u.uTime.value += dt;
        u.uEnergy.value = energy;
        u.uPetals.value = this.motion[2];
        u.uTwist.value = this.variant.twist * (0.4 + 2.2 * this.motion[3]);
        // Swing through the slices of the fractal that keep its windows deep and open.
        this.morph = (this.morph + dt * (0.04 + 0.3 * this.motion[2])) % (2 * Math.PI);
        u.uMorph.value = 0.85 - 0.45 * Math.cos(this.morph);
        u.uHue.value = (u.uHue.value + dt * (0.02 + 0.1 * this.motion[4])) % 1;
        u.uZoom.value = (u.uZoom.value + dt * (0.12 + 0.9 * this.motion[0])) % 6;
        this.finish.uniforms.uKick.value = this.beat;

        this.tuneQuality(dt);
    }

    fly(bpm, dt) {
        const cruise = flightSpeed(bpm, this.energy, this.variant.stride);
        this.speed += (cruise - this.speed) * ease(dt, TUNNEL.tempoResponseSeconds);
        this.travel = (this.travel + this.speed * (1 + TUNNEL.surge * this.beat) * dt) % TUNNEL.loop;

        const eye = bend(this.travel, this.uniforms.uEye.value);
        bend(this.travel + TUNNEL.lookAhead, this._ahead);
        const z = this._z.subVectors(this._ahead, eye).normalize();
        // Bank into the turn.
        this.roll += (-z.x * 1.1 - this.roll) * ease(dt, 0.5);
        this._up.set(Math.sin(this.roll), Math.cos(this.roll), 0);
        // Screen right for a viewer looking down +z, so the pipe's bends are not mirrored.
        const x = this._x.crossVectors(this._up, z).normalize();
        const y = this._y.crossVectors(z, x);
        this.uniforms.uView.value.set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
    }

    /** Push the newest levels in at the viewer's end; older ones sit further down the pipe. */
    recordHistory(audio, dt) {
        const data = this.historyData;
        const row = TUNNEL.historySamples * 4;
        this.historyClock += dt * TUNNEL.historyRate;
        while (this.historyClock >= 1) {
            this.historyClock -= 1;
            data.copyWithin(4, 0, row - 4);
            data.copyWithin(row + 4, row, 2 * row - 4);
            for (let i = 0; i < 4; i++) data[i] = 255 * audio.getAverage(i);
            data[row] = 255 * audio.getAverage(4);
            data[row + 1] = 255 * audio.getAverage(5);
            data[row + 2] = 255 * this.beat;
            this.history.needsUpdate = true;
        }
        this.uniforms.uHistoryShift.value = (0.5 - this.historyClock) / TUNNEL.historySamples;
    }

    /** The pipe is all fill cost, so a struggling GPU gets fewer pixels. */
    tuneQuality(dt) {
        this.frameTime += dt;
        this.frames++;
        if (this.frameTime < 1) return;
        const slow = this.frameTime / this.frames > this.tuning.slowFrameSeconds;
        this.frameTime = this.frames = 0;
        if (slow && this.quality > TUNNEL.minQuality) {
            this.quality = Math.max(TUNNEL.minQuality, this.quality * 0.8);
            this.onResize(this.width, this.height, this.pixelRatio);
        }
    }

    onResize(width = 1, height = 1, pixelRatio = 1) {
        Object.assign(this, { width, height, pixelRatio });
        // Frame by the shorter side, so a portrait phone sees the same pipe.
        const side = Math.min(width, height);
        this.uniforms.uFit.value.set(width / side, height / side).divideScalar(TUNNEL.focal);
        const budget = Math.sqrt(this.tier().pixels / (width * height));
        this.postProcess.setSize(width, height, Math.min(pixelRatio, budget) * this.quality);
    }

    onDispose() {
        this.history.dispose();
    }
}

// What a host may adjust through `context.tuning` (see ThreeVisualizer).
const tuning = { slowFrameSeconds: TUNNEL.slowFrameSeconds };

const tunnelSceneDefinition = {
    id: 'tunnel',
    name: 'Audio Tunnel',
    randomStartVariant: true,
    variants: TUNNEL.variants,
    tuning,
    create: (ctx) => new TunnelScene({
        id: 'tunnel',
        name: 'Audio Tunnel',
        variants: TUNNEL.variants,
        renderer: ctx.renderer,
        context: ctx,
        tuning,
    }),
};

export { TunnelScene, tunnelSceneDefinition, bend, flightSpeed };
