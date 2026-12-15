import { it, expect } from 'vitest';
import { bowGeometry, caneGeometry, caneStripes, caneTurns } from '../../scripts/scenes/ChristmasTrimmings.js';
import { bowRise, lidBowScale } from '../../scripts/scenes/ChristmasRoom.js';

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
