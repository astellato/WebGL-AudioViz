/*
    PolyworldScene.js - fly over moving triangle strips of water and grass.
    Recycle whole tiles beyond the view so turns never need new geometry.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { POLYWORLD as world } from '../config.js';
import { PolyworldFlight } from './PolyworldFlight.js';
import { buildMap, buildTile, cloudTile } from './PolyworldMap.js';
import { polyVertex, polyFragment } from '../shaders/Polyworld.js';
import { PolyworldFlock } from './PolyworldFlock.js';
import { PolyworldGrove } from './PolyworldGrove.js';
import { PolyworldLanterns } from './PolyworldLanterns.js';
import { PolyworldMoonlight } from './PolyworldMoonlight.js';

class PolyworldScene extends ThreeVisualizer {
    constructor(context) {
        super({ ...polyworldDefinition, renderer: context.renderer, context });
        const f = this.flight = new PolyworldFlight();
        this.uniforms = {
            uFlow: { value: 0 }, uBands: { value: f.bands }, uWind: { value: f.wind },
            uWaves: { value: f.waves }, uShadow: { value: null },
            // Filled by the lanterns, nearest first; w = 0 is an unused slot.
            uLights: { value: Array.from({ length: world.lanterns.lights }, () => new THREE.Vector4()) },
            uMoon: { value: Array.from({ length: world.moonlight.shafts }, () => new THREE.Vector4()) },
            uDecks: { value: world.clouds.decks.map(d => new THREE.Vector4(...d.offset, d.wind, d.sparse)) },
        };
        this.extras = [];
        // Create every variant's keys before the materials copy the uniforms.
        for (const variant of this.variants) this.applyVariant(variant);
        this.applyVariant(this.variants[0]);
        this.onResize();
    }

    // Strings are colours; numbers (night) pass through as they are.
    applyVariant({ name, ...palette }) {
        for (const [key,value] of Object.entries(palette)) {
            if (typeof value === 'number') {
                (this.uniforms[key] ??= { value }).value = value;
                continue;
            }
            this.uniforms[key] ??= { value: new THREE.Color() };
            this.uniforms[key].value.set(value);
        }
    }

    configurePostProcess(handler) {
        handler.addRenderPass(this.scene,this.camera);
        handler.addUnrealBloomOutputPass(.25,.65,.95);
        handler.addFXAAPass();
    }

    build() {
        const { size, tile } = world;
        const map = buildMap();
        // The cloud lattice and its shadow sample the same drifting field.
        // Preserve the full range of the density peaks for the upper layers.
        const mask = Uint8Array.from(map.points, p => THREE.MathUtils.clamp(p.cloud*64,0,255));
        const shadow = new THREE.DataTexture(mask,size,size,THREE.RedFormat);
        shadow.wrapS = shadow.wrapT = THREE.RepeatWrapping;
        shadow.magFilter = shadow.minFilter = THREE.LinearFilter;
        shadow.needsUpdate = true;
        this.uniforms.uShadow.value = shadow;
        const defines = {
            MAP_SIZE: size.toFixed(1), BANK: world.bank.toFixed(2),
            WAVE_COUNT: this.flight.waves.length,
            WAVE_SPEED: world.rippleSpeed.toFixed(2), WAVE_LIFE: world.rippleSeconds.toFixed(2),
            WAVE_RADIUS: world.rippleRadius.toFixed(2), WAVE_HEIGHT: world.rippleHeight.toFixed(2),
            WAVE_WIDTH: world.rippleHalfWidth.toFixed(2),
            CLOUD_THRESHOLD: world.clouds.threshold.toFixed(2), CLOUD_STEP: world.clouds.step.toFixed(2),
            CLOUD_GROWTH: world.clouds.growth.toFixed(2),
            LIGHT_COUNT: world.lanterns.lights, LIGHT_FALLOFF: world.lanterns.falloff.toFixed(3),
            LIGHT_TINT: world.lanterns.tint.toFixed(3), LIGHT_GLOW: world.lanterns.glow.toFixed(3),
            SHAFT_COUNT: world.moonlight.shafts, MOON_DIM: world.moonlight.dim.toFixed(3),
            MOON_LIFT: world.moonlight.lift.toFixed(3), DECK_COUNT: world.clouds.decks.length,
        };
        const material = new THREE.ShaderMaterial({
            vertexShader: polyVertex, fragmentShader: polyFragment,
            uniforms: this.uniforms, side: THREE.DoubleSide, defines,
        });
        const { extras } = world;
        if (extras.flock) this.extras.push(new PolyworldFlock(this.uniforms, defines));
        if (extras.grove) this.extras.push(new PolyworldGrove(map, this.uniforms, defines));
        if (extras.lanterns) this.extras.push(new PolyworldLanterns(map, this.uniforms, defines));
        this.extras.push(new PolyworldMoonlight(this.uniforms, defines));
        for (const extra of this.extras) this.scene.add(...extra.meshes);
        const sky = cloudTile();
        sky.computeBoundingSphere();
        sky.boundingSphere.radius += .25; // breeze only
        this.tiles = [];
        for (let z = 0; z < size; z += tile) {
            for (let x = 0; x < size; x += tile) {
                const ground = buildTile(map,x,z);
                ground.computeBoundingSphere();
                ground.boundingSphere.radius += 2.3 + 2.1*world.rippleHeight; // hills and wave crests
                const mesh = new THREE.Mesh(ground,material);
                const clouds = new THREE.Mesh(sky,material);
                clouds.position.set(x,0,z);
                mesh.add(clouds);
                this.scene.add(mesh);
                this.tiles.push({ mesh, x: x + tile/2, z: z + tile/2 });
            }
        }
    }

    onResize() {
        const camera = this.camera;
        // Give portrait screens a little altitude and limit the footprint
        // on ultrawide displays so no tile wraps in sight.
        camera.fov = world.fov;
        camera.zoom = Math.max(1,camera.aspect / 2.25);
        camera.far = 105;
        camera.updateProjectionMatrix();
    }

    onUpdate(audio, beats, dt) {
        const { flight: f, camera } = this;
        f.advance(audio,beats,dt);
        this.uniforms.uFlow.value = f.flow;
        const height = world.altitude + 1.8*Math.sin(f.time*.22) + world.speedClimb*f.speed/world.peakSpeed
            + Math.max(0,1-camera.aspect)*6;
        camera.position.set(f.x,height,f.z);
        camera.rotation.set(-world.pitch + .067*Math.sin(f.time*.17), -f.angle, -.085*f.bank, 'YXZ');

        const { size } = world;
        for (const { mesh, x, z } of this.tiles) {
            mesh.position.set(size*Math.round((f.x-x)/size), 0, size*Math.round((f.z-z)/size));
        }
        for (const extra of this.extras) extra.update(f, audio, beats, dt, camera);
    }

    onDispose() {
        this.uniforms.uShadow.value?.dispose();
    }
}

const polyworldDefinition = {
    id: 'polyworld', name: 'Polyworld', variants: world.variants,
    create: context => new PolyworldScene(context),
};

export { polyworldDefinition };
