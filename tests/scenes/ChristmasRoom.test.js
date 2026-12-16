import { it, expect } from 'vitest';
import * as THREE from 'three';
import { joinFlatCells } from '../../scripts/scenes/ChristmasRoom.js';

// A box whose vertices within `band` of an edge count as moved, as rough
// masonry's chips move them: near a second face as well as on their own.
function roughBox(w, h, d, segments, band) {
    const box = new THREE.BoxGeometry(w, h, d, ...segments);
    const { position } = box.attributes;
    const half = [w/2, h/2, d/2];
    const moved = new Uint8Array(position.count);
    for (let i = 0; i < position.count; i++) {
        const p = [position.getX(i), position.getY(i), position.getZ(i)];
        moved[i] = p.filter((c, k) => Math.abs(c) > half[k]-band).length >= 2;
    }
    return { box, moved };
}

const triangles = geometry => Array.from({ length: geometry.index.count/3 }, (_, t) =>
    [0, 1, 2].map(k => geometry.index.getX(3*t+k)));

// The face a vertex belongs to, from its normal: BoxGeometry's faces share none.
const faceOf = (geometry, i) => {
    const n = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, i);
    return `${Math.round(n.x)},${Math.round(n.y)},${Math.round(n.z)}`;
};

function facts(geometry) {
    const position = geometry.attributes.position;
    const v = i => new THREE.Vector3().fromBufferAttribute(position, i);
    const area = {}, edges = new Map();
    let backwards = 0;
    for (const [a, b, c] of triangles(geometry)) {
        const cross = v(b).sub(v(a)).cross(v(c).sub(v(a)));
        const n = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, a);
        if (cross.dot(n) <= 0) backwards++;
        const face = faceOf(geometry, a);
        area[face] = (area[face] ?? 0)+cross.length()/2;
        for (const [from, to] of [[a, b], [b, c], [c, a]]) {
            const key = Math.min(from, to)+'-'+Math.max(from, to);
            edges.set(key, (edges.get(key) ?? 0)+(from < to ? 1 : 1000));
        }
    }
    // An edge inside a face is crossed once each way (1001); the face's own
    // border once (1 or 1000). A T-junction leaves a long edge used once
    // where the border has none.
    const border = [...edges].filter(([, use]) => use === 1 || use === 1000).map(([key]) => key).sort();
    const bad = [...edges].filter(([, use]) => use !== 1 && use !== 1000 && use !== 1001).length;
    return { area, border, bad, backwards };
}

it('covers the flat inside of each masonry face with a few triangles, leaving the surface whole', () => {
    const { box, moved } = roughBox(3.54, 5.6, .64, [51, 80, 10], .07);
    const before = facts(box);
    const original = new Set(triangles(box).map(t => t.join()));
    const touching = triangles(box).filter(t => t.some(i => moved[i])).map(t => t.join());
    joinFlatCells(box, moved);
    const after = facts(box);

    expect(triangles(box).length).toBeLessThan(original.size/3);
    expect(after.backwards).toBe(0);
    expect(after.bad).toBe(0);
    expect(after.border).toEqual(before.border);
    for (const [face, area] of Object.entries(before.area)) expect(after.area[face]).toBeCloseTo(area, 9);
    // The chipped band keeps every triangle it had.
    const kept = new Set(triangles(box).map(t => t.join()));
    for (const t of touching) expect(kept.has(t)).toBe(true);
});

it('handles insides one cell wide, or a single cell, without dropping or doubling any', () => {
    for (const segments of [[3, 8, 3], [3, 3, 3], [4, 12, 2]]) {
        const { box, moved } = roughBox(1, 2, .5, segments, .2);
        const before = facts(box);
        joinFlatCells(box, moved);
        const after = facts(box);
        expect(after.bad).toBe(0);
        expect(after.backwards).toBe(0);
        expect(after.border).toEqual(before.border);
        for (const [face, area] of Object.entries(before.area)) expect(after.area[face]).toBeCloseTo(area, 9);
    }
});
