import { it, expect } from 'vitest';
import * as THREE from 'three';
import { PartKit } from '../../scripts/scenes/ChristmasParts.js';

// Three boards one behind another, added back to front.
function kit(material) {
    const parts = new PartKit();
    const board = new THREE.BoxGeometry(1, 1, .1);
    for (const z of [-.4, 0, .4]) parts.add(material, board, 0xffffff, 0, 0, z);
    board.dispose();
    return parts;
}

// The z of the front face of the part each run of 36 vertices belongs to.
function fronts(mesh) {
    const { position } = mesh.geometry.attributes;
    const out = [];
    for (let start = 0; start < position.count; start += 36) {
        let front = -Infinity;
        for (let i = start; i < start + 36; i++) front = Math.max(front, position.getZ(i));
        out.push(+front.toFixed(3));
    }
    return out;
}

it('merges parts in the order they were added', () => {
    const material = new THREE.MeshBasicMaterial();
    const [mesh] = kit(material).build(new THREE.Group());
    expect(fronts(mesh)).toEqual([-.35, .05, .45]);
});

it('merges the furthest-forward part first when asked, so it hides the rest from the depth test', () => {
    const material = new THREE.MeshBasicMaterial();
    const parent = new THREE.Group();
    const [mesh] = kit(material).build(parent, true);
    expect(fronts(mesh)).toEqual([.45, .05, -.35]);
    expect(parent.children).toEqual([mesh]);
    // Nothing is lost or changed by the reordering, only its draw order.
    expect(mesh.geometry.attributes.position.count).toBe(3*36);
    expect(Object.keys(mesh.geometry.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv']);
});
