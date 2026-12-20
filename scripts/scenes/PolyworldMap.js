/*
    PolyworldMap.js - every triangle has its own centre and can rise
    independently. A folded wall between each pair opens as they part.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { POLYWORLD as world } from '../config.js';

const { size, tile, maxLevel, bank } = world;
const tau = 2 * Math.PI;
const wrap = n => (n % size + size) % size;
const index = (x, z) => wrap(z) * size + wrap(x);

// Warp the coast, the river network and the steps in the seabed separately.
// Integer frequencies make the last row join the first, even on a diagonal.
function sample(x, z) {
    const u = x * tau / size, v = z * tau / size;
    const a = u + .11*Math.sin(4*v + u) + .038*Math.sin(11*v - 3*u);
    const b = v + .12*Math.cos(3*u - v) + .046*Math.sin(8*u + 5*v);
    const coast = 4.8*Math.sin(4*a + b) + 4*Math.cos(5*b - a)
        + 2.8*Math.sin(7*a - 6*b) + 1.5*Math.cos(13*a + 9*b)
        + .65*Math.sin(23*u + 14*v) + .48*Math.cos(21*v - 13*u) + 1.3;
    const river = Math.abs(Math.sin(3*u + 2*v + .65*Math.sin(6*v) + .24*Math.cos(11*u - 5*v))) * 8
        - 1.12 - .55*Math.sin(8*v + u);
    const step = 5*Math.cos(3*a - 2*b) + 4*Math.sin(4*b + a) + 2*Math.sin(5*u + 6*v) - 1.3;
    // Broad slopes form single steps between the taller waterfall ledges.
    const slope = 2.4*Math.sin(2*a + b) + 1.4*Math.cos(2*b - a);
    const cloud = Math.sin(6*u + 3*v) + Math.cos(11*v - 2*u)
        + .65*Math.sin(9*u - 9*v) + .35*Math.sin(13*u + 21*v) + .23*Math.cos(22*u - 17*v);
    return { x, z, coast: Math.min(coast, river), step, slope, cloud, wet: false };
}

function face(a, b, c, x, z) {
    const land = Number(a.coast + b.coast + c.coast > 0);
    // Mark shared corners before building any tiles, so beaches follow
    // the actual water triangles across tile boundaries and the map seam.
    if (!land) a.wet = b.wet = c.wet = true;
    const ledge = (a.step + b.step + c.step > 0 ? .5 : -.5)*maxLevel;
    const level = Math.round(ledge + (a.slope + b.slope + c.slope)/3);
    const y = THREE.MathUtils.clamp(level,-maxLevel,maxLevel) + land*bank;
    return { land, x, z, y };
}

function buildMap() {
    const points = Array.from({ length: size*size }, (_, i) => sample(i % size, Math.floor(i / size)));
    const cells = points.map((a, i) => {
        const x = i % size, z = Math.floor(i / size);
        const b = points[index(x+1,z)], c = points[index(x,z+1)], d = points[index(x+1,z+1)];
        // Near a contour, follow its slope instead of cutting sawteeth
        // across it. Inland the two diagonals alternate.
        const field = Math.abs(a.step) < 1.5 ? 'step' : Math.abs(a.coast) < 1.5 ? 'coast'
            : Math.abs(a.slope - Math.round(a.slope)) > .3 ? 'slope' : null;
        const flip = field ? Math.abs(b[field]-c[field]) < Math.abs(a[field]-d[field]) : (x+z) % 2;
        // Compute centres before wrapping the far corners back to zero.
        const top = face(a,b,flip ? c : d, x + (flip ? 1 : 2)/3, z + 1/3);
        const bottom = face(c,d,flip ? b : a, x + (flip ? 2 : 1)/3, z + 2/3);
        return { top, bottom, flip, left: flip ? top : bottom, right: flip ? bottom : top };
    });
    return { points, cells };
}

// The triangle under a map point, for anything that walks, sails or lands.
function faceAt({ cells }, x, z) {
    const fx = wrap(x), fz = wrap(z);
    const cx = Math.floor(fx), cz = Math.floor(fz);
    const cell = cells[index(cx,cz)];
    const u = fx - cx, v = fz - cz;
    return (cell.flip ? u + v < 1 : u > v) ? cell.top : cell.bottom;
}

const stride = 10;

function geometry(data) {
    const buffer = new THREE.InterleavedBuffer(data, stride);
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
    mesh.setAttribute('surface', new THREE.InterleavedBufferAttribute(buffer, 4, 3));
    mesh.setAttribute('facet', new THREE.InterleavedBufferAttribute(buffer, 1, 7));
    mesh.setAttribute('faceCenter', new THREE.InterleavedBufferAttribute(buffer, 2, 8));
    return mesh;
}

function buildTile({ points, cells }, x0, z0) {
    // Two tops and three shared quads per cell.
    const ground = new Float32Array(tile*tile*18*stride);
    const indices = new Uint16Array(tile*tile*24);
    let at = 0, next = 0;
    // Positions are in map coordinates. Each tile moves by whole map widths.
    // At the far map edge the sample wraps but the position must not.
    function corner(x, z) {
        const point = points[index(x,z)];
        return x === size || z === size ? { ...point, x, z } : point;
    }

    // The shader reads surface.y and facet as a beach flag and tint on
    // the ground, or the fraction up a wall and its height on a cliff.
    function vertex(p, face, kind, detail, facet) {
        ground[at++] = p.x;
        ground[at++] = face.y;
        ground[at++] = p.z;
        ground[at++] = kind;
        ground[at++] = detail;
        ground[at++] = p.coast;
        ground[at++] = p.step;
        ground[at++] = facet;
        ground[at++] = face.x;
        ground[at++] = face.z;
    }

    function top(a, b, c, face) {
        const kind = face.land;
        const tint = Math.sin((a.x+b.x+c.x)*15.23 + (a.z+b.z+c.z)*7.37);
        const beach = Number(kind && (a.wet || b.wet || c.wet));
        const i = at/stride;
        indices.set([i,i+1,i+2],next);
        next += 3;
        vertex(a,face,kind,beach,tint);
        vertex(b,face,kind,beach,tint);
        vertex(c,face,kind,beach,tint);
    }

    // Each endpoint gets the same centre as the top it touches, including
    // across tile boundaries. Level neighbours start with a zero-area wall.
    function wall(a, b, one, two) {
        const high = one.y >= two.y ? one : two, low = high === one ? two : one;
        const height = high.y-low.y;
        const kind = height ? (high.land ? 2 : 3) : 5 + high.land;
        const i = at/stride;
        indices.set([i,i+1,i+2, i+1,i+3,i+2],next);
        next += 6;
        vertex(a,high,kind,1,height);
        vertex(b,high,kind,1,height);
        vertex(a,low,kind,0,height);
        vertex(b,low,kind,0,height);
    }

    for (let z = z0; z < z0 + tile; z++) {
        for (let x = x0; x < x0 + tile; x++) {
            const a = corner(x,z), b = corner(x+1,z), c = corner(x,z+1), d = corner(x+1,z+1);
            const cell = cells[index(x,z)];
            const { flip } = cell;
            top(a,flip ? c : d,b,cell.top);
            top(c,d,flip ? b : a,cell.bottom);
            wall(a,b,cell.top,cells[index(x,z-1)].bottom);
            wall(a,c,cell.left,cells[index(x-1,z)].right);
            wall(flip ? b : a,flip ? c : d,cell.top,cell.bottom);
        }
    }
    const mesh = geometry(ground);
    mesh.setIndex(new THREE.BufferAttribute(indices,1));
    return mesh;
}

// All sky tiles share this fixed lattice. The moving density field tells
// each triangle when to grow from its centre and when to fold away.
// surface.z names the deck, so the shader can find its offset and wind.
function cloudTile() {
    const { spacing, decks } = world.clouds;
    const data = [];
    function triangle(a, b, c, height, layer, deck) {
        const cx = (a[0]+b[0]+c[0])/3, cz = (a[1]+b[1]+c[1])/3;
        const tint = Math.sin(cx*45.69 + cz*22.11);
        for (const [x,z] of [a,b,c]) {
            data.push(x, height, z, 4, layer, deck, 0, tint, cx, cz);
        }
    }
    decks.forEach(({ base, layers }, deck) => {
        for (let layer = 0; layer < layers; layer++) {
            const height = base + layer*spacing;
            for (let z = 0; z < tile; z++) {
                for (let x = 0; x < tile; x++) {
                    const a = [x,z], b = [x+1,z], c = [x,z+1], d = [x+1,z+1];
                    const flip = (x+z+layer+deck) % 2;
                    triangle(a,flip ? c : d,b,height,layer,deck);
                    triangle(c,d,flip ? b : a,height,layer,deck);
                }
            }
        }
    });
    return geometry(new Float32Array(data));
}

export { buildMap, buildTile, cloudTile, faceAt, sample };
