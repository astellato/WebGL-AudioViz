/*
    ParticleDanceScene.js - frequency-driven orbital filaments around an eclipse.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { PARTICLE_LOOM } from '../config.js';
import { orbitVertex, lightFragment, skyVertex, skyFragment } from '../shaders/ParticleLoom.js';

function orbitGeometry(seeds, ages) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(seeds, 3));
    geometry.setAttribute('age', new THREE.Float32BufferAttribute(ages, 1));
    return geometry;
}

class ParticleDanceScene extends ThreeVisualizer {
    constructor(options) {
        super({ ...options, usePostProcess: false });
        this.uniforms = {
            phase: { value: 0 }, time: { value: 0 },
            beatAge: { value: 0 }, beatPower: { value: 0 },
            fit: { value: new THREE.Vector2(1, 1) }, pixels: { value: 1 },
            bands: { value: new THREE.Vector3() }, folds: { value: 3 },
            motion: { value: new THREE.Vector3() },
            cold: { value: new THREE.Color() }, warm: { value: new THREE.Color() },
        };
        this.cameraAngle = 0;
        this.camera.position.set(0, 0, PARTICLE_LOOM.cameraRadius);
        this.applyVariant(this.variants[0]);
    }

    build() {
        const { count, segments } = this.context.platformMobile ? PARTICLE_LOOM.mobile : PARTICLE_LOOM.desktop;
        const heads = [], wakes = [], ages = [];
        for (let i = 0; i < count; i++) {
            const seed = [Math.random() * Math.PI * 2, Math.random(), Math.random()];
            heads.push(...seed);
            for (let j = 0; j < segments; j++) {
                wakes.push(...seed, ...seed);
                ages.push(j / segments, (j + 1) / segments);
            }
        }

        const light = {
            vertexShader: orbitVertex, fragmentShader: lightFragment, uniforms: this.uniforms,
            transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
        };
        const particles = new THREE.Points(orbitGeometry(heads, new Float32Array(count)),
            new THREE.ShaderMaterial({ ...light, defines: { PARTICLE_HEAD: 1 } }));
        const trails = new THREE.LineSegments(orbitGeometry(wakes, ages), new THREE.ShaderMaterial(light));
        const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            vertexShader: skyVertex, fragmentShader: skyFragment, uniforms: this.uniforms,
            depthTest: false, depthWrite: false,
        }));
        for (const layer of [sky, trails, particles]) {
            layer.frustumCulled = false; // Seed bounds do not describe the generated paths.
            this.scene.add(layer);
        }
        this.onResize(this.context.width, this.context.height, this.context.pixelRatio);
    }

    applyVariant(variant = PARTICLE_LOOM.variants[0]) {
        this.speed = variant.speed;
        this.uniforms.folds.value = variant.folds;
        this.uniforms.cold.value.set(variant.colors[0]);
        this.uniforms.warm.value.set(variant.colors[1]);
    }

    onUpdate(audio, beats, dt) {
        const u = this.uniforms;
        // The analyzer already applies time-based attack/release to each band.
        u.bands.value.set(
            (audio.getAverage(0) + audio.getAverage(1)) * .5,
            (audio.getAverage(2) + audio.getAverage(3)) * .5,
            (audio.getAverage(4) + audio.getAverage(5)) * .5,
        );
        // Keep light responsive, but give positions and the camera more inertia.
        const motion = u.motion.value.lerp(u.bands.value, -Math.expm1(-dt / PARTICLE_LOOM.motionResponseSeconds));
        const speedScale = THREE.MathUtils.lerp(PARTICLE_LOOM.idleSpeed, PARTICLE_LOOM.peakSpeed, motion.x);
        u.phase.value += dt * this.speed * speedScale;
        const energy = (motion.x + motion.y + motion.z) / 3;
        this.cameraAngle += dt * energy * (.18 + .45 * energy);
        const elevation = .31 * Math.sin(this.cameraAngle * .73);
        const radius = PARTICLE_LOOM.cameraRadius;
        this.camera.position.set(
            radius * Math.cos(elevation) * Math.sin(this.cameraAngle),
            radius * Math.sin(elevation),
            radius * Math.cos(elevation) * Math.cos(this.cameraAngle),
        );
        this.camera.lookAt(0, 0, 0);
        u.time.value += dt;
        u.beatAge.value += dt;
        if (beats.onBeat) {
            u.beatAge.value = 0;
            u.beatPower.value = beats.strength;
        }
    }

    onResize(width = 1, height = 1, pixelRatio = 1) {
        const side = Math.min(width, height);
        this.camera.zoom = side / height;
        this.camera.updateProjectionMatrix();
        this.uniforms.fit.value.set(side / width, side / height);
        this.uniforms.pixels.value = side * pixelRatio;
    }
}

const particleDanceSceneDefinition = {
    id: 'particles',
    name: 'Particle Dance',
    randomStartVariant: true,
    variants: PARTICLE_LOOM.variants,
    create: (ctx) => new ParticleDanceScene({
        id: 'particles', name: 'Particle Dance', variants: PARTICLE_LOOM.variants,
        renderer: ctx.renderer, context: ctx,
    }),
};

export { ParticleDanceScene, particleDanceSceneDefinition };
