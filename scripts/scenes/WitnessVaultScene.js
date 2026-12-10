/*
    WitnessVaultScene.js - fly north, east, up and down an endless vault of faces.

    The whole place is one ray marched surface on a full screen quad (see
    shaders/WitnessVault.js). This class flies the camera, listens for big
    changes in the music to turn at, and keeps the picture affordable.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { WitnessFlight } from './WitnessFlight.js';
import { buildFaceMap } from './WitnessFace.js';
import { MusicChangeDetector } from '../audio/MusicChangeDetector.js';
import { WITNESS_VAULT as vault } from '../config.js';
import { vaultVertex, vaultFragment } from '../shaders/WitnessVault.js';

const CLOSED = -0.3;
const OPEN = 1.35;

class WitnessVaultScene extends ThreeVisualizer {
    constructor(context) {
        super({ ...witnessVaultDefinition, renderer: context.renderer, context });
        this.quality = context.platformMobile ? vault.quality.mobile : vault.quality.desktop;
        this.flight = new WitnessFlight({ cell: vault.cell, climbChance: vault.climbChance });
        this.change = new MusicChangeDetector(vault.change);
        this.clock = 0;
        this.speed = vault.idleSpeed;
        this.frameTime = 1/60;
        this.scale = 1;
        this.side = new THREE.Vector3();
        this.aim = new THREE.Vector3();
        this.uniforms = {
            faceMap: { value: null },
            ramp: { value: vault.variants[0].ramp.map(() => new THREE.Color()) },
            jewel: { value: new THREE.Color() }, fog: { value: new THREE.Color() },
            lightColor: { value: new THREE.Color() },
            eye: { value: new THREE.Vector3() }, view: { value: new THREE.Matrix3() },
            lens: { value: new THREE.Vector2(1,1) }, pixel: { value: 0.001 },
            flow: { value: 0 }, middle: { value: 0 }, high: { value: 0 },
            pulse: { value: 0 }, wave: { value: 100 }, oculus: { value: CLOSED },
        };
        this.applyVariant(this.variants[0]);
        this.fit(context.width || 1,context.height || 1,context.pixelRatio || 1);
    }

    configurePostProcess(handler) {
        handler.addRenderPass(this.scene,this.camera);
        handler.addUnrealBloomPass(0.30,0.7,0.82);
        handler.addOutputPass();
        handler.addFXAAPass();
    }

    applyVariant({ ramp, jewel, fog, light }) {
        const u = this.uniforms;
        ramp.forEach((color,i) => u.ramp.value[i].set(color));
        u.jewel.value.set(jewel);
        u.fog.value.set(fog);
        u.lightColor.value.set(light);
    }

    build() {
        this.uniforms.faceMap.value = buildFaceMap();
        const material = new THREE.ShaderMaterial({
            uniforms: this.uniforms, vertexShader: vaultVertex, fragmentShader: vaultFragment,
            depthTest: false, depthWrite: false,
            defines: {
                STEPS: this.quality.steps, RANGE: this.quality.range.toFixed(1),
                SPACING: vault.cell[0].toFixed(3), STOREY: vault.cell[1].toFixed(3),
            },
        });
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
        screen.frustumCulled = false;
        this.scene.add(screen);
    }

    onResize(width, height, pixelRatio) { this.fit(width,height,pixelRatio); }

    onDispose() {
        if (this.uniforms.faceMap.value) this.uniforms.faceMap.value.dispose();
    }

    /** Size the buffers to the pixel budget; the last pass scales up to the canvas. */
    fit(width, height, pixelRatio) {
        this.frame = [width,height,pixelRatio];
        const budget = Math.sqrt(this.quality.pixels/(width*height*pixelRatio**2));
        const ratio = pixelRatio*Math.min(1,budget)*this.scale;
        this.postProcess.setSize(width,height,ratio);
        const aspect = width/height;
        // Widen the lens on a tall screen so the faces stay in the picture.
        const tangent = Math.tan(vault.fieldOfView*Math.PI/360)*Math.max(1,Math.min(1.5,1/aspect));
        this.uniforms.lens.value.set(tangent*aspect,tangent);
        this.uniforms.pixel.value = 2*tangent/(height*ratio);
    }

    // Trade sharpness for speed when the GPU cannot keep up.
    keepUp(dt) {
        this.frameTime += (dt-this.frameTime)*(1-Math.exp(-dt/1.2));
        if (this.frameTime < vault.quality.slowFrameSeconds || this.scale <= vault.quality.minScale) return;
        this.scale = Math.max(vault.quality.minScale,this.scale*0.85);
        this.frameTime = 1/60;
        this.fit(...this.frame);
    }

    onUpdate(audio, beats, dt) {
        const u = this.uniforms;
        const ease = rate => 1-Math.exp(-rate*dt);
        const bass = (audio.getAverage(0)+audio.getAverage(1))/2;
        const mid = (audio.getAverage(2)+audio.getAverage(3))/2;
        const high = (audio.getAverage(4)+audio.getAverage(5))/2;
        this.clock += dt;
        u.middle.value += (mid-u.middle.value)*ease(7);
        u.high.value += (high-u.high.value)*ease(7);
        u.wave.value += dt*26;
        u.pulse.value *= Math.exp(-dt*2.2);
        if (beats.onBeat) {
            u.wave.value = 0;
            u.pulse.value = Math.min(1,beats.strength);
        }
        if (this.change.update(audio,dt)) this.flight.turn();

        const { flight } = this;
        const hurry = flight.pending ? vault.turnSpeed : 0;
        const speed = vault.idleSpeed+vault.bassSpeed*bass+vault.beatSpeed*u.pulse.value+hurry;
        this.speed += (speed-this.speed)*ease(4);
        flight.advance(this.speed*dt,dt);
        u.oculus.value += ((flight.climbing ? OPEN : CLOSED)-u.oculus.value)*ease(flight.climbing ? 4 : 1.5);
        u.flow.value += dt*(0.5+1.5*u.middle.value+0.8*u.high.value+1.2*u.pulse.value);

        const { camera } = this;
        this.side.crossVectors(flight.forward,flight.up);
        camera.position.copy(flight.position)
            .addScaledVector(this.side,0.38*Math.sin(this.clock*0.37))
            .addScaledVector(flight.up,0.24*Math.sin(this.clock*0.53));
        camera.up.copy(flight.up);
        this.aim.copy(camera.position).addScaledVector(flight.forward,5)
            .addScaledVector(this.side,0.5*Math.sin(this.clock*0.29))
            .addScaledVector(flight.up,0.3*Math.sin(this.clock*0.41));
        camera.lookAt(this.aim);
        camera.rotateZ(-0.2*flight.bank+0.03*Math.sin(this.clock*0.31));
        camera.updateMatrixWorld();
        u.eye.value.copy(camera.position);
        u.view.value.setFromMatrix4(camera.matrixWorld);
        this.keepUp(dt);
    }
}

const witnessVaultDefinition = {
    id: 'witness-vault', name: 'Witness Vault', variants: vault.variants,
    create: context => new WitnessVaultScene(context),
};

export { witnessVaultDefinition };
