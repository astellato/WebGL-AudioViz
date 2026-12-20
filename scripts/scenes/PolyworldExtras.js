/*
    PolyworldExtras.js - what the flock, trees and lanterns share:
    one material recipe over the scene's own uniforms, so a variant change
    recolours them with the terrain, and a seeded random for repeatable runs.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { extrasFragment } from '../shaders/PolyworldExtras.js';

// The same uniform objects as the terrain, plus each element's own.
function extrasMaterial(uniforms, vertexShader, defines, extra = {}) {
    return new THREE.ShaderMaterial({
        vertexShader, fragmentShader: extrasFragment,
        uniforms: { ...uniforms, ...extra }, defines, side: THREE.DoubleSide,
    });
}

// Flat triangles, one colour each: every corner is its own vertex.
function flatGeometry(triangles, extra) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(2), 3));
    for (const [name, values] of Object.entries(extra ?? {})) {
        geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 1));
    }
    return geometry;
}

function instanceAttribute(geometry, name, count, size) {
    const attribute = new THREE.InstancedBufferAttribute(new Float32Array(count*size), size);
    geometry.setAttribute(name, attribute);
    return attribute;
}

// Instances wander the whole map, so bounds would only cost time.
function instancedMesh(geometry, material, count) {
    geometry.instanceCount = count;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
}

// mulberry32: the same flock, forest and lanterns on every run.
function seeded(seed) {
    return () => {
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

const ease = (dt, seconds) => -Math.expm1(-dt / seconds);

export { extrasMaterial, flatGeometry, instanceAttribute, instancedMesh, seeded, ease };
