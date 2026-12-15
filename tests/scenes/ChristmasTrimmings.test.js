import { it, expect } from 'vitest';
import * as THREE from 'three';
import { bowGeometry, caneGeometry, caneStripes, caneTurns, dropStraightRings } from '../../scripts/scenes/ChristmasTrimmings.js';
import { bowRise, lidBowScale } from '../../scripts/scenes/ChristmasRoom.js';

const { PI } = Math;

const bounds = geometry => {
    geometry.computeBoundingBox();
    return geometry.boundingBox;
};

it('sits a lid bow on its present within the height the boughs leave for it', () => {
    const { min, max } = bounds(bowGeometry(true));
    expect(min.y).toBeGreaterThanOrEqual(-1e-6);
    // The tallest lid (a hatbox's) plus the full-size bow.
    expect(.04+max.y*lidBowScale).toBeLessThanOrEqual(bowRise);
});

it('hangs a bow from its knot with the tails falling below the loops', () => {
    const { min, max } = bounds(bowGeometry());
    expect(max.x-min.x).toBeGreaterThan(.8);
    expect(max.x-min.x).toBeLessThan(1.1);
    expect(min.y).toBeLessThan(-.45);
    expect(max.y).toBeLessThan(.3);
});

it('hangs a candy cane from the crown of its hook', () => {
    const { min, max } = bounds(caneGeometry());
    expect(max.y).toBeCloseTo(.05, 2);
    expect(min.y).toBeLessThan(-1.1);
});

// Each ring a tube's triangles no longer use must be exactly what its kept
// neighbours interpolate to where it sits.
function droppedRingsInterpolate(tube) {
    const ring = tube.parameters.radialSegments+1;
    const kept = [...new Set(Array.from(tube.index.array, i => Math.floor(i/ring)))].sort((a, b) => a-b);
    let dropped = 0;
    for (let k = 1; k < kept.length; k++) {
        for (let i = kept[k-1]+1; i < kept[k]; i++, dropped++) {
            const t = (i-kept[k-1])/(kept[k]-kept[k-1]);
            for (const name of ['position', 'normal', 'uv']) {
                const { array, itemSize } = tube.attributes[name];
                const at = (r, j) => array[r*ring*itemSize+j];
                for (let j = 0; j < ring*itemSize; j++) {
                    expect(at(i, j)).toBeCloseTo(at(kept[k-1], j)+(at(kept[k], j)-at(kept[k-1], j))*t, 5);
                }
            }
        }
    }
    return { kept, dropped };
}

it('spends one quad per side on each straight run of a tube', () => {
    const straight = dropStraightRings(new THREE.TubeGeometry(
        new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(.3, 2, -.4)), 40, .1, 8));
    expect(straight.index.count/3).toBe(16);
    expect(droppedRingsInterpolate(straight).dropped).toBe(39);
    const bend = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
        [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 0), new THREE.Vector3(2, 0, 1)]), 24, .1, 8);
    expect(dropStraightRings(bend).index.count/3).toBe(24*8*2);
});

it('joins the rings along a cane\'s shaft and end, keeping the hook as it was', () => {
    const cane = caneGeometry();
    const { kept, dropped } = droppedRingsInterpolate(cane);
    expect(dropped).toBeGreaterThan(50);
    expect(cane.index.count/3).toBe((kept.length-1)*10*2);
    // Every ring round the hook stays: 1 to 1+PI*hook along the cane.
    const length = 1+PI*.2+.12;
    for (let i = 0; i <= 96; i++) {
        const s = i/96*length;
        if (s > 1.01 && s < 1+PI*.2-.01) expect(kept).toContain(i);
    }
});

it('stripes a cane mostly white, with a spiral of red', () => {
    const map = caneStripes();
    const { data, width, height } = map.image;
    const red = (i, j) => data[(j*width+i)*4+1] < 100;
    const reds = Array.from({ length: width }, (_, i) => red(i, 0)).filter(Boolean).length;
    expect(reds/width).toBeGreaterThan(.25);
    expect(reds/width).toBeLessThan(.5);
    // One step round the cane moves the stripe along it: a spiral, not rings.
    const shift = width/caneTurns/height;
    expect(Array.from({ length: width-shift }, (_, i) => red(i, 1) === red(i+shift, 0)).every(Boolean)).toBe(true);
    map.dispose();
});

it('turns a candlestick of the asked height with a socket wide enough for the candle', async () => {
    const { candlestickGeometry } = await import('../../scripts/scenes/ChristmasTrimmings.js');
    for (const height of [.285, .375, .655]) {
        const geometry = candlestickGeometry(height);
        const { min, max } = bounds(geometry);
        expect(min.y).toBeCloseTo(0);
        expect(max.y).toBeCloseTo(height, 2);
        // The foot is the widest part, and wider for a taller stick.
        expect(max.x).toBeGreaterThan(.1);
        // Nothing narrower than the candle (4.85 cm radius) round the socket's rim.
        const { position } = geometry.attributes;
        for (let i = 0; i < position.count; i++) {
            if (position.getY(i) > height-.001) {
                expect(Math.hypot(position.getX(i), position.getZ(i))).toBeGreaterThanOrEqual(.0499);
            }
        }
    }
});

it('meshes soft parts as one surface with its faces and normals turned outward', async () => {
    const { softGeometry, softSurface, polarBear } = await import('../../scripts/scenes/ChristmasTrimmings.js');
    const ball = [{ a: [0, 0, 0], ra: .1, k: .01 }];
    const geometry = softGeometry(ball, [-.15, -.15, -.15], [.15, .15, .15], .01);
    const { position, normal } = geometry.attributes;
    const index = geometry.index.array;
    for (let i = 0; i < position.count; i++) {
        const r = Math.hypot(position.getX(i), position.getY(i), position.getZ(i));
        // Within the creases of the cloth.
        expect(Math.abs(r-.1)).toBeLessThan(.004);
        expect(position.getX(i)*normal.getX(i)+position.getY(i)*normal.getY(i)+position.getZ(i)*normal.getZ(i)).toBeGreaterThan(0);
    }
    for (let f = 0; f < index.length; f += 3) {
        const [a, b, c] = [index[f], index[f+1], index[f+2]].map(i => [position.getX(i), position.getY(i), position.getZ(i)]);
        const u = b.map((v, m) => v-a[m]), w = c.map((v, m) => v-a[m]);
        const face = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
        expect(face[0]*a[0]+face[1]*a[1]+face[2]*a[2]).toBeGreaterThan(0);
    }
    // The bear's limbs, head and ears are one piece with its body.
    const bear = softGeometry(polarBear.parts, [-.17, -.02, -.1], [.15, .33, .22], .006);
    const parent = Array.from({ length: bear.attributes.position.count }, (_, i) => i);
    const root = i => parent[i] === i ? i : (parent[i] = root(parent[i]));
    const faces = bear.index.array;
    for (let f = 0; f < faces.length; f += 3) {
        parent[root(faces[f+1])] = root(faces[f]);
        parent[root(faces[f+2])] = root(faces[f]);
    }
    expect(new Set(parent.map((_, i) => root(i))).size).toBe(1);
    // Its eyes sit on the front of its head.
    const eye = softSurface(polarBear.parts, [polarBear.head[0], polarBear.head[1], .3], [0, 0, -1]);
    expect(eye[2]).toBeGreaterThan(polarBear.head[2]+.04);
});
