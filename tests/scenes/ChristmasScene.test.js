import { it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { christmasDefinition } from '../../scripts/scenes/ChristmasScene.js';
import { CHRISTMAS } from '../../scripts/config.js';

function room() {
    const scene = christmasDefinition.create({
        renderer: { domElement: { height: 720 }, render() {} }, width: 1280, height: 720,
    });
    scene.activate();
    return scene;
}

const audio = band => ({ getAverage: i => Number(i === band) });

it('lets the upper mids lift the steam independently of the adjacent bands', () => {
    const scene = room();
    const { age, warmth } = scene.room.steam;
    scene.update(audio(2),null,.05);
    const idleSpeed = age.value;
    expect(idleSpeed).toBeGreaterThan(0);
    expect(warmth.value).toBe(0);
    scene.update(audio(3),null,.05);
    const lift = warmth.value;
    expect(age.value-idleSpeed).toBeGreaterThan(idleSpeed);
    scene.update(audio(4),null,.05);
    expect(warmth.value).toBeLessThan(lift);
    expect(warmth.value).toBeGreaterThan(0);
    scene.dispose();
});

it('settles into a visibly lower fire and dimmer lights between songs', () => {
    const scene = room();
    const play = level => {
        for (let i = 0; i < 50; i++) scene.update({ getAverage: () => level }, null, .05);
        const sizes = scene.lights.size.array.subarray(0,scene.bulbs.length);
        return [scene.firelight.intensity,scene.treeLower.intensity,scene.candlelight.intensity,
            sizes.reduce((sum,n) => sum+n,0)];
    };
    const music = play(.8);
    const quiet = play(0);
    quiet.forEach((value,i) => {
        expect(value).toBeGreaterThan(0);
        expect(music[i]).toBeGreaterThan(value*1.6);
    });
    scene.dispose();
});

it('reuses textures after a scene switch and releases shared maps once', () => {
    const scene = room();
    const maps = new Map();
    scene.scene.traverse(object => {
        for (const value of Object.values(object.material ?? {})) {
            if (!value?.isTexture || maps.has(value)) continue;
            maps.set(value, 0);
            value.addEventListener('dispose', () => maps.set(value, maps.get(value)+1));
        }
    });
    expect(maps.size).toBeGreaterThan(0);
    scene.deactivate();
    scene.activate();
    expect([...maps.values()].every(count => count === 0)).toBe(true);
    scene.dispose();
    expect([...maps.values()].every(count => count === 1)).toBe(true);
});

it('keeps bass, vocal and treble responses independent and eased', () => {
    const scene = room();
    scene.update(audio(-1), null, .05);
    const baseLight = scene.candlelight.intensity;
    const baseDrift = scene.drift;
    for (const band of [0, 3, 5]) {
        scene.time = scene.drift = 0;
        scene.update(audio(band), null, .05);
        const responses = [scene.fire.bass.value, scene.candlelight.intensity-baseLight, scene.drift-baseDrift];
        expect(responses.map(x => x > 0)).toEqual([band === 0, band === 3, band === 5]);
        expect(scene.fire.bass.value).toBeLessThan(.5);
        scene.levels.fill(0);
    }
    scene.dispose();
});

it('limits dense beats to isolated bursts and lets the sparks expire', () => {
    const scene = room();
    const beat = { onBeat: true, strength: 1 };
    const active = () => scene.sparks.filter(s => s.age < 1).length;
    scene.update(audio(-1), beat, .05);
    const first = active();
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < 8; i++) scene.update(audio(-1), beat, .05);
    expect(active()).toBe(first);
    for (let i = 0; i < 22; i++) scene.update(audio(-1), null, .05);
    expect(active()).toBe(0);
    scene.dispose();
});

it('visits both sides of the room and returns to the opening shot without a cut', () => {
    const scene = room();
    const sample = t => {
        scene.time = t;
        scene.update(audio(-1), null, 0);
        return scene.camera.position.clone();
    };
    const start = sample(0);
    const xs = Array.from({ length: 20 }, (_, i) => sample(CHRISTMAS.tourSeconds*i/20).x);
    expect(Math.min(...xs)).toBeLessThan(-2);
    expect(Math.max(...xs)).toBeGreaterThan(2);
    expect(sample(CHRISTMAS.tourSeconds-.01).distanceTo(start)).toBeLessThan(.01);
    scene.dispose();
});

it('drives the train from the analyzer tempo and keeps the snow behind the frost', () => {
    const scene = room();
    const music = { getAverage: () => .8, getRelativeTotal: () => .8, getBpm: () => 120 };
    for (let i = 0; i < 400; i++) scene.update(music, null, .05);
    expect(scene.train.run.speed).toBeCloseTo(2*Math.PI*CHRISTMAS.train.wheelRadius*2, 2);
    // A host analyzer without a tempo or overall level still moves it.
    for (let i = 0; i < 400; i++) scene.update({ getAverage: () => .8 }, null, .05);
    expect(scene.train.run.speed).toBeCloseTo(2*Math.PI*CHRISTMAS.train.wheelRadius*CHRISTMAS.train.fallbackBpm/60, 2);
    const order = name => scene.scene.children.filter(o => o.renderOrder === name).length;
    expect(order(-.75)).toBe(1);
    expect(order(-.5)).toBe(2);
    scene.dispose();
});

it('hangs a painting over the sideboard whose cottage windows follow the vocal range', () => {
    const scene = room();
    const painting = scene.scene.getObjectByName('painting');
    expect(painting.position.x).toBeGreaterThan(6);
    expect(painting.position.y).toBeGreaterThan(1.8);
    scene.update(audio(2), null, .05);
    expect(painting.material.uniforms.glow.value).toBeGreaterThan(0);
    scene.update(audio(-1), null, 5);
    expect(painting.material.uniforms.glow.value).toBeLessThan(.01);
    scene.dispose();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('loads its surfaces from the public folder unless a host supplies the URLs', () => {
    vi.stubGlobal('document', {});
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture());
    const host = christmasDefinition.create({
        renderer: { domElement: { height: 720 }, render() {} }, width: 1280, height: 720,
        tuning: { textureUrl: name => `data:image/webp;${name}` },
    });
    host.activate();
    const urls = load.mock.calls.map(([url]) => url);
    expect(urls).toContain('data:image/webp;brick');
    expect(urls.every(url => url.startsWith('data:image/webp;'))).toBe(true);
    host.dispose();

    // A host without the optional painting image keeps the painted shader.
    load.mockClear();
    const bare = christmasDefinition.create({
        renderer: { domElement: { height: 720 }, render() {} }, width: 1280, height: 720,
        tuning: { textureUrl: name => {
            if (name === 'painting') throw new Error('not shipped');
            return `data:image/webp;${name}`;
        } },
    });
    bare.activate();
    expect(bare.scene.getObjectByName('painting').material.uniforms.useMap.value).toBe(0);
    bare.dispose();

    load.mockClear();
    const web = room();
    expect(load.mock.calls.map(([url]) => url)).toContain(`${import.meta.env.BASE_URL}christmas/brick.webp`);
    web.dispose();
});
