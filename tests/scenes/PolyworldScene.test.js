import { expect, it, vi } from 'vitest';
import { POLYWORLD as world } from '../../scripts/config.js';
import { buildMap, buildTile, cloudTile } from '../../scripts/scenes/PolyworldMap.js';
import { polyworldDefinition } from '../../scripts/scenes/PolyworldScene.js';

it('uses all nine terraces for both water and raised land', () => {
    const { cells } = buildMap();
    const heights = [new Set(),new Set()];
    for (const { top, bottom } of cells) {
        for (const face of [top,bottom]) heights[face.land].add(face.y);
    }
    const levels = [-4,-3,-2,-1,0,1,2,3,4];
    expect(heights[0]).toEqual(new Set(levels));
    expect(heights[1]).toEqual(new Set(levels.map(level => level + world.bank)));
});

it('puts sand on land touching water and leaves inland triangles grassy', () => {
    const tile = buildTile(buildMap(),0,0);
    const { surface, position } = tile.attributes;
    const wet = new Set(), land = [];
    for (let i = 0; i < tile.index.count; i += 3) {
        const ids = tile.index.array.subarray(i,i+3);
        const kind = surface.getX(ids[0]);
        if (kind > 1) continue;
        const corners = Array.from(ids,j => `${position.getX(j)},${position.getZ(j)}`);
        if (!kind) {
            for (const corner of corners) wet.add(corner);
        } else if (ids.every(j => position.getX(j) > 0 && position.getX(j) < world.tile
            && position.getZ(j) > 0 && position.getZ(j) < world.tile)) {
            // Only interior corners have all their neighbours in this tile.
            land.push({ corners, sand: surface.getY(ids[0]) });
        }
    }
    expect(new Set(land.map(face => face.sand))).toEqual(new Set([0,1]));
    for (const { corners, sand } of land) {
        expect(sand).toBe(Number(corners.some(corner => wet.has(corner))));
    }
});

it('joins the last strip to the first, including the falls over the seam', () => {
    const map = buildMap();
    const { size, tile } = world;
    const expected = [], actual = [];
    for (let z = 0; z < size; z++) {
        const one = map.cells[size*z].left, two = map.cells[size*z+size-1].right;
        if (one.y === two.y) continue;
        const [high,low] = one.y > two.y ? [one,two] : [two,one];
        expected.push([z, high.y, low.y, high.land ? 2 : 3]);
    }
    for (let z = 0; z < size; z += tile) {
        const strip = buildTile(map,0,z);
        const { position, surface, faceCenter } = strip.attributes;
        for (let i = 0; i < strip.index.count; i += 3) {
            const [a,b,c] = strip.index.array.subarray(i,i+3);
            if (position.getX(a) || position.getX(b) || position.getX(c)) continue;
            if (surface.getY(b) === 0) continue; // second half of a wall
            // Even the folded sides connect centres on opposite sides of the wrap.
            expect(Math.abs(faceCenter.getX(a)-faceCenter.getX(c))).toBeGreaterThan(size-2);
            if (position.getY(a) === position.getY(c)) continue;
            actual.push([position.getZ(a), position.getY(a), position.getY(c), surface.getX(a)]);
        }
    }
    expect(expected.some(([, ,low,kind]) => low < 0 && kind === 3)).toBe(true);
    expect(actual).toHaveLength(expected.length);
    actual.forEach((face,i) => face.forEach((value,j) => expect(value).toBeCloseTo(expected[i][j])));
});

it('gives each top and cloud triangle one centre, distinct from its neighbours', () => {
    const ground = buildTile(buildMap(),0,0);
    const clouds = cloudTile();
    for (const mesh of [ground,clouds]) {
        const { position, surface, faceCenter } = mesh.attributes;
        const centers = new Set();
        const count = mesh.index?.count ?? position.count;
        let error = 0;
        for (let i = 0; i < count; i += 3) {
            const ids = mesh.index ? mesh.index.array.subarray(i,i+3) : [i,i+1,i+2];
            const kind = surface.getX(ids[0]);
            if (kind > 1 && kind !== 4) continue;
            const x = ids.reduce((s,j) => s+position.getX(j),0)/3;
            const z = ids.reduce((s,j) => s+position.getZ(j),0)/3;
            for (const j of ids) {
                error = Math.max(error,Math.abs(faceCenter.getX(j)-x),Math.abs(faceCenter.getY(j)-z));
            }
            centers.add(`${faceCenter.getX(ids[0])},${faceCenter.getY(ids[0])},${position.getY(ids[0])}`);
        }
        expect(error).toBeLessThan(.00001);
        const layers = world.clouds.decks.reduce((sum, deck) => sum + deck.layers, 0);
        expect(centers.size).toBe(2*world.tile**2*(mesh === clouds ? layers : 1));
    }
});

it('builds once, switches light without resetting the flight and releases its cloud shadow', () => {
    const renderer = { getPixelRatio: () => 1, getSize: target => target.set(1280,720) };
    const scene = polyworldDefinition.create({ renderer, width: 1280, height: 720 });
    expect(scene.uniforms.uShadow.value).toBeNull();
    scene.activate();
    const shadow = scene.uniforms.uShadow.value;
    const dispose = vi.fn();
    shadow.addEventListener('dispose',dispose);
    const audio = { getAverage: () => .5, getRelativeTotal: () => .5 };
    scene.onUpdate(audio,{},1/60);
    const before = scene.camera.position.clone();
    const sea = scene.uniforms.sea.value.clone();
    scene.deactivate();
    scene.update(audio,{},1/60);
    scene.activate();
    scene.setVariant(1);
    expect(scene.uniforms.sea.value.equals(sea)).toBe(false);
    expect(scene.uniforms.uShadow.value).toBe(shadow);
    expect(scene.camera.position.equals(before)).toBe(true);
    // Night turns the lantern light on; a daylight variant turns it back off.
    expect(scene.uniforms.night.value).toBe(0);
    scene.setVariant(world.variants.findIndex(v => v.name === 'Night'));
    expect(scene.uniforms.night.value).toBe(1);
    scene.setVariant(0);
    expect(scene.uniforms.night.value).toBe(0);
    scene.dispose();
    expect(dispose).toHaveBeenCalledOnce();
});
