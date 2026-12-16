/*
    ChristmasParts.js - merge many small painted or wooden parts into a few
    meshes, and lay wood grain along each board at the room's real scale.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const pose = new THREE.Object3D();
const tint = new THREE.Color();

// Collect transformed, tinted copies of geometries per material, then draw
// each material's parts as a single mesh.
export class PartKit {
    constructor() {
        this.parts = new Map();
    }

    add(material, geometry, color, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
        pose.position.set(x, y, z);
        pose.scale.set(sx, sy, sz);
        pose.rotation.set(rx, ry, rz, 'YXZ');
        pose.updateMatrix();
        const part = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(pose.matrix);
        for (const name of Object.keys(part.attributes)) {
            if (!['position', 'normal', 'uv'].includes(name)) part.deleteAttribute(name);
        }
        part.clearGroups();
        tint.set(color);
        const colors = new Float32Array(part.attributes.position.count*3);
        for (let i = 0; i < colors.length; i += 3) colors.set([tint.r, tint.g, tint.b], i);
        part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        if (!this.parts.has(material)) this.parts.set(material, []);
        this.parts.get(material).push(part);
        return part;
    }

    // One material's parts as a single geometry, for instancing.
    merged(material) {
        const parts = this.parts.get(material);
        this.parts.delete(material);
        const geometry = mergeGeometries(parts);
        parts.forEach(part => part.dispose());
        return geometry;
    }

    // nearFirst: for parts only ever seen from +z, like the room's woodwork.
    // Merged with the furthest-forward faces first, the depth test skips the
    // faces they hide (a panel's frame behind its raised field) instead of
    // shading them and painting over them.
    build(parent, nearFirst = false) {
        const meshes = [];
        for (const [material, parts] of this.parts) {
            if (nearFirst) byFront(parts);
            const mesh = new THREE.Mesh(mergeGeometries(parts), material);
            parts.forEach(part => part.dispose());
            parent.add(mesh);
            meshes.push(mesh);
        }
        this.parts.clear();
        return meshes;
    }
}

// Nearest first: what the camera, looking in from +z, sees in front.
const byFront = parts => {
    const front = new Map(parts.map(part => {
        part.computeBoundingBox();
        return [part, part.boundingBox.max.z];
    }));
    return parts.sort((a, b) => front.get(b)-front.get(a));
};

/**
 * Static meshes sharing a material, as one mesh drawn once: each one's
 * geometry baked where the mesh placed it (relative to its parent, where the
 * result belongs), indexed as it was. `nearFirst` orders them as
 * PartKit.build does; `groups` keeps a group per mesh, in the order given, so
 * a part can still be found (a mesh with one material draws them all at once).
 */
export function mergeMeshes(meshes, { nearFirst = false, groups = false } = {}) {
    const [{ material, renderOrder }] = meshes;
    let parts = meshes.map(mesh => {
        if (mesh.material !== material) throw new Error('mergeMeshes: the meshes must share one material');
        mesh.updateMatrix();
        const part = mesh.geometry.clone().applyMatrix4(mesh.matrix);
        part.clearGroups();
        return part;
    });
    if (nearFirst) parts = byFront(parts);
    const merged = new THREE.Mesh(mergeGeometries(parts, groups), material);
    merged.renderOrder = renderOrder;
    parts.forEach(part => part.dispose());
    return merged;
}

// A board with softened edges. Its texture coordinates are in metres divided
// by `tile`, with the grain (the texture's u axis) along the board's longest
// side, so a thin stile and a wide sill show the same grain at the same scale.
export function boardGeometry(w, h, d, tile, seed = 0, bevel = .01) {
    const radius = Math.min(bevel, w*.45, h*.45, d*.45);
    const geometry = new RoundedBoxGeometry(w, h, d, 1, radius);
    const { position, normal, uv } = geometry.attributes;
    const size = [w, h, d];
    const grain = size.indexOf(Math.max(...size));
    const offset = [(seed*.6180339)%1, (seed*.7548776)%1];
    const coords = [0, 0, 0];
    for (let i = 0; i < uv.count; i++) {
        coords[0] = position.getX(i);
        coords[1] = position.getY(i);
        coords[2] = position.getZ(i);
        const n = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
        const facing = n.indexOf(Math.max(...n));
        const across = [0, 1, 2].filter(axis => axis !== facing);
        const along = across.includes(grain) ? grain : across[0];
        const other = across.find(axis => axis !== along);
        uv.setXY(i, coords[along]/tile+offset[0], coords[other]/tile+offset[1]);
    }
    return geometry;
}
