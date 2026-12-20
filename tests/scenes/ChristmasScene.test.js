import { it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { christmasDefinition } from '../../scripts/scenes/ChristmasScene.js';
import { seatElf } from '../../scripts/scenes/ChristmasVisitors.js';
import { CHRISTMAS } from '../../scripts/config.js';

function room() {
    const scene = christmasDefinition.create({
        renderer: { domElement: { height: 720 }, render() {} }, width: 1280, height: 720,
    });
    scene.activate();
    return scene;
}

const audio = band => ({ getAverage: i => Number(i === band) });

it('relights the room at the same audio level and restores Christmas Eve', () => {
    const scene = room();
    const sample = () => {
        scene.update(audio(-1), null, 0);
        return {
            ambient: scene.ambient.intensity, candles: scene.candlelight.intensity,
            window: scene.windowLight.intensity, tree: scene.treeLower.color.clone(),
            halo: scene.lights.size.getX(scene.bulbs.length),
        };
    };
    const eve = sample();
    scene.setVariant(1);
    const candle = sample();
    expect(candle.ambient).toBeLessThan(eve.ambient);
    expect(candle.candles).toBeGreaterThan(eve.candles);
    expect(candle.halo).toBeGreaterThan(eve.halo);
    scene.setVariant(2);
    const moon = sample();
    expect(moon.window).toBeGreaterThan(eve.window);
    expect(moon.tree.b).toBeGreaterThan(moon.tree.r);
    scene.setVariant(0);
    expect(sample()).toEqual(eve);
    scene.dispose();
});

it('gives each elf seat an offscreen entrance on the actual tour', () => {
    const scene = room();
    scene.scene.getObjectByName('christmas-elf').removeFromParent();
    const rolls = [0,.1,.9, 0,.5,.9, 0,.9,.9];
    scene.updateElf = seatElf(scene.scene, scene.train.caboose, () => rolls.shift());
    const elf = scene.scene.getObjectByName('christmas-elf');
    const visits = new Set();
    for (let i = 0; i < 3*127; i++) {
        scene.update(audio(-1),null,1);
        if (elf.visible && scene.room.cull(scene.camera).intersectsObject(elf)) {
            visits.add(elf.parent === scene.train.caboose ? 'train' : elf.position.y > 2 ? 'mantel' : 'chair');
        }
    }
    expect(visits).toEqual(new Set(['chair','mantel','train']));
    scene.dispose();
});

it('culls off-camera baubles and restores their transforms and colors when the camera returns', () => {
    const scene = room();
    const balls = scene.scene.children.find(o => o.isInstancedMesh && o.material.clearcoat === 1);
    const count = balls.count;
    const matrices = balls.instanceMatrix.array.slice(), colors = balls.instanceColor.array.slice();
    const camera = new THREE.PerspectiveCamera(60, 1, .01, 100);
    camera.position.set(CHRISTMAS.globe.x, CHRISTMAS.globe.y, 4.4);
    scene.room.cull(camera);
    expect(balls.count).toBeGreaterThan(0);
    expect(balls.count).toBeLessThan(count);
    camera.position.z = -10;
    scene.room.cull(camera);
    expect(balls.visible).toBe(false);
    camera.position.z = 30;
    scene.room.cull(camera);
    expect(balls.visible).toBe(true);
    expect(balls.count).toBe(count);
    expect(balls.instanceMatrix.array).toEqual(matrices);
    expect(balls.instanceColor.array).toEqual(colors);
    scene.dispose();
});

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

it('shows the whole portrait frame while keeping the tour inside the furnished wall', () => {
    const scene = room();
    const [left, right] = CHRISTMAS.tourBounds;
    const portrait = scene.scene.getObjectByName('painting').position;
    const corners = [-.92,.92].flatMap(x => [-.68,.68].map(y =>
        new THREE.Vector3(portrait.x+x, portrait.y+y, portrait.z)));
    const ray = new THREE.Vector3();
    for (const aspect of [4/3, 16/9, 21/9]) {
        scene.camera.aspect = aspect;
        scene.camera.updateProjectionMatrix();
        let lowest = Infinity, highest = -Infinity, framed = false;
        for (let i = 0; i < 300; i++) {
            scene.time = CHRISTMAS.tourSeconds*i/300;
            scene.update(audio(-1), null, 0);
            const { camera } = scene;
            camera.updateMatrixWorld();
            framed ||= corners.every(point => {
                const { x, y, z } = ray.copy(point).project(camera);
                return Math.max(Math.abs(x), Math.abs(y)) < .97 && Math.abs(z) <= 1;
            });
            // Follow the frame's border to the back wall, or the floor in front of it.
            for (let k = 0; k <= 20; k++) {
                const s = k/10-1;
                for (const [u, v] of [[-1, s], [1, s], [s, -1], [s, 1]]) {
                    ray.set(u, v, .5).unproject(camera).sub(camera.position);
                    const wall = ray.z < 0 ? (.05-camera.position.z)/ray.z : Infinity;
                    const floor = ray.y < 0 ? -camera.position.y/ray.y : Infinity;
                    const t = Math.min(wall, floor);
                    // Above the ceiling garland the wall is out of view of any shot.
                    if (t === Infinity || camera.position.y+t*ray.y > 5.6) continue;
                    const x = camera.position.x+t*ray.x;
                    lowest = Math.min(lowest, x);
                    highest = Math.max(highest, x);
                }
            }
        }
        expect(lowest).toBeGreaterThan(left);
        expect(highest).toBeLessThan(right);
        expect(framed).toBe(true);
    }
    scene.dispose();
});

it('thickens the snow with the music, sways it with the bass and hurries it with the treble', () => {
    const scene = room();
    const settle = (levels, seconds = 6) => {
        for (let t = 0; t < seconds; t += .05) scene.update({ getAverage: i => levels[Math.floor(i/2)] }, null, .05);
    };
    // How many flakes outside are showing at all.
    const falling = () => {
        const { tint } = scene.snowLights;
        let shown = 0;
        for (let i = 0; i < tint.count; i++) if (tint.getX(i) > .01) shown++;
        return shown;
    };
    settle([0, 0, 0]);
    const quiet = { flakes: falling(), sway: scene.swayWidth, wind: scene.wind };
    settle([1, 0, 0], 1);
    expect(scene.swayWidth).toBeGreaterThan(quiet.sway*3);
    settle([.9, .9, .9]);
    expect(falling()).toBeGreaterThan(quiet.flakes*2.5);
    expect(falling()).toBeLessThanOrEqual(CHRISTMAS.snowCount);
    expect(quiet.flakes).toBeGreaterThan(0);
    scene.dispose();
});

it('hangs a snow globe at the front of the tree whose flakes fall with the treble', () => {
    const scene = room();
    const { globe, tree } = CHRISTMAS;
    expect(scene.scene.getObjectByName('snow-globe').position.z).toBeGreaterThan(tree.z+.5);
    const fallen = treble => {
        const before = scene.globeSnow.map(f => f.y);
        scene.update({ getAverage: i => i >= 4 ? treble : 0 }, null, .05);
        // Ignore the flakes that settled and started again at the top.
        return scene.globeSnow.reduce((sum, f, i) => sum+Math.max(0, before[i]-f.y), 0);
    };
    for (let i = 0; i < 40; i++) fallen(1);
    const loud = fallen(1);
    for (let i = 0; i < 40; i++) fallen(0);
    expect(loud).toBeGreaterThan(fallen(0)*5);
    // Every flake stays inside the glass.
    const { position } = scene.lights;
    let inside = 0;
    for (let i = 0; i < position.count; i++) {
        const d = Math.hypot(position.getX(i)-globe.x, position.getY(i)-globe.y, position.getZ(i)-globe.z);
        if (d < globe.radius) inside++;
    }
    expect(inside).toBeGreaterThanOrEqual(scene.globeSnow.length);
    // The tour comes in close to it.
    const ray = new THREE.Vector3();
    let closest = 0;
    for (let i = 0; i < 400; i++) {
        scene.time = CHRISTMAS.tourSeconds*i/400;
        scene.update(audio(-1), null, 0);
        scene.camera.updateMatrixWorld();
        ray.set(globe.x, globe.y, globe.z).project(scene.camera);
        const distance = scene.camera.position.distanceTo(new THREE.Vector3(globe.x, globe.y, globe.z));
        if (Math.abs(ray.x) < .3 && Math.abs(ray.y) < .3) closest = Math.max(closest, 1/distance);
    }
    expect(1/closest).toBeLessThan(1.8);
    scene.dispose();
});

// Where each stocking's part of a mesh merged for all five lies: one group each.
function perStocking(mesh) {
    const { index, attributes: { position } } = mesh.geometry, point = new THREE.Vector3();
    return mesh.geometry.groups.map(({ start, count }) => {
        const box = new THREE.Box3();
        for (let i = start; i < start+count; i++) box.expandByPoint(point.fromBufferAttribute(position, index ? index.getX(i) : i));
        return box;
    });
}

it('embroiders a name on each stocking, with a little one in the middle', () => {
    const scene = room();
    const labels = perStocking(scene.scene.getObjectByName('stocking-names'));
    expect(labels).toHaveLength(5);
    const [little] = labels.slice(4);
    expect(Math.abs(little.getCenter(new THREE.Vector3()).x)).toBeLessThan(.2);
    expect(little.getSize(new THREE.Vector3()).x).toBeLessThan(labels[0].getSize(new THREE.Vector3()).x*.7);
    scene.dispose();
});

it('keeps the boughs from cutting through the baubles and the snow globe', () => {
    const scene = room();
    const { x, z } = CHRISTMAS.tree;
    const { globe } = CHRISTMAS;
    const sprays = scene.scene.children.find(o => o.isInstancedMesh && o.material.alphaTest === .34);
    const baubles = scene.scene.children.filter(o => o.isInstancedMesh && o.material.isMeshPhysicalMaterial &&
        o.material.metalness < 1);
    const matrix = new THREE.Matrix4(), inverse = new THREE.Matrix4(), scale = new THREE.Vector3();
    const balls = [{ center: new THREE.Vector3(globe.x, globe.y, globe.z), radius: globe.radius }];
    for (const set of baubles) for (let i = 0; i < set.count; i++) {
        set.getMatrixAt(i, matrix);
        const center = new THREE.Vector3().setFromMatrixPosition(matrix);
        // The tree's, not those on the ceiling garland above it.
        if (Math.hypot(center.x-x, center.z-z) < 1.7 && center.y < 4.35) {
            balls.push({ center, radius: scale.setFromMatrixScale(matrix).x/2 });
        }
    }
    expect(balls.length).toBeGreaterThan(60);
    const local = new THREE.Vector3();
    let cut = 0;
    for (let i = 0; i < sprays.count; i++) {
        sprays.getMatrixAt(i, matrix);
        scale.setFromMatrixScale(matrix);
        inverse.copy(matrix).invert();
        for (const { center, radius } of balls) {
            local.copy(center).applyMatrix4(inverse);
            // Where the needles are, short of the texture's sparse corners.
            const ox = Math.max(0, Math.abs(local.x)-.42)*scale.x, oy = Math.max(0, Math.abs(local.y)-.42)*scale.y;
            if (Math.hypot(ox, oy, local.z) < radius) cut++;
        }
    }
    expect(cut).toBe(0);
    scene.dispose();
});

it('keeps candy canes, stockings and their hangers clear of the baubles', () => {
    const scene = room();
    const balls = [], matrix = new THREE.Matrix4(), point = new THREE.Vector3();
    const instances = scene.scene.children.filter(o => o.isInstancedMesh);
    for (const set of instances.filter(o => o.material.clearcoat > 0)) {
        for (let i = 0; i < set.count; i++) {
            set.getMatrixAt(i,matrix);
            const center = new THREE.Vector3().setFromMatrixPosition(matrix);
            const radius = matrix.getMaxScaleOnAxis()/2;
            expect(balls.some(b => b.center.distanceTo(center) < b.radius+radius)).toBe(false);
            balls.push({ center, radius });
        }
    }
    expect(balls.length).toBeGreaterThan(100);
    const mantel = balls.filter(({ center }) => Math.abs(center.x) < 2.2 && center.y < 2.5);
    expect(mantel.length).toBeGreaterThan(10);
    function checkStocking(mesh, transform) {
        const { position } = mesh.geometry.attributes;
        let clearance = Infinity;
        for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position,i).applyMatrix4(transform);
            for (const { center, radius } of mantel) clearance = Math.min(clearance,point.distanceTo(center)-radius);
        }
        expect(clearance).toBeGreaterThan(.005);
    }
    for (const name of ['stocking-hooks','stocking-loops','stocking-names']) {
        checkStocking(scene.scene.getObjectByName(name),matrix.identity());
    }
    const socks = instances.filter(o => o.material.side === THREE.DoubleSide && o.material.bumpScale === .012);
    expect(socks.reduce((n,o) => n+o.count,0)).toBe(5);
    for (const set of socks) for (let i = 0; i < set.count; i++) {
        set.getMatrixAt(i,matrix);
        checkStocking(set,matrix);
    }
    const canes = instances.find(o => o.material.map === scene.room.drawn.stripes);
    expect(canes.count).toBeGreaterThan(14);
    const { position } = canes.geometry.attributes;
    for (let i = 0; i < canes.count; i++) {
        canes.getMatrixAt(i,matrix);
        const hook = new THREE.Vector3().setFromMatrixPosition(matrix);
        const nearby = balls.filter(b => b.center.distanceTo(hook) < .45);
        for (let j = 0; j < position.count; j++) {
            point.fromBufferAttribute(position,j).applyMatrix4(matrix);
            if (nearby.some(b => b.center.distanceTo(point) < b.radius)) throw new Error(`Cane ${i} cuts a bauble`);
        }
    }
    scene.dispose();
});

it('lays a square doily over the side table with its corners hanging off the edge', () => {
    const scene = room();
    const doily = scene.scene.getObjectByName('doily');
    const { position } = doily.geometry.attributes;
    let widest = 0, lowest = 0;
    for (let i = 0; i < position.count; i++) {
        const out = Math.hypot(position.getX(i), position.getZ(i));
        widest = Math.max(widest, out);
        lowest = Math.min(lowest, position.getY(i));
        // Nothing lies inside the table top's edge below its surface.
        if (out < .5) expect(Math.abs(position.getY(i))).toBeLessThan(1e-9);
    }
    expect(widest).toBeGreaterThan(.5);
    expect(lowest).toBeLessThan(-.1);
    scene.dispose();
});

it('hangs the children\'s drawings from school among the ornaments', () => {
    const scene = room();
    expect(scene.room.drawn.aeonArt).toBeDefined();
    expect(scene.room.drawn.cosmoArt).toBeDefined();
    scene.dispose();
});

it('sits a polar bear doudou on the left of the armchair\'s seat', () => {
    const scene = room();
    const bear = scene.scene.getObjectByName('doudou');
    // The chair's seat runs between its arms at x -4.94 and -3.68, its top at .82.
    expect(bear.position.x).toBeGreaterThan(-4.75);
    expect(bear.position.x).toBeLessThan(-4.31);
    expect(bear.position.y).toBeCloseTo(.82);
    scene.dispose();
});

it('hangs every light on the tree on a bough, none out in the air', () => {
    const scene = room();
    const { x, z } = CHRISTMAS.tree;
    const sprays = scene.scene.children.find(o => o.isInstancedMesh && o.material.alphaTest === .34);
    const matrix = new THREE.Matrix4();
    const twigs = Array.from({ length: sprays.count }, (_, i) => {
        sprays.getMatrixAt(i, matrix);
        return new THREE.Vector3().setFromMatrixPosition(matrix);
    });
    const lights = scene.bulbs.filter(b => Math.hypot(b.x-x, b.z-z) < 1.7 && b.y > .7 && b.y < 4.3);
    expect(lights.length).toBeGreaterThan(300);
    for (const { x: bx, y: by, z: bz } of lights) {
        const nearest = Math.min(...twigs.map(t => Math.hypot(t.x-bx, t.y-by, t.z-bz)));
        expect(nearest).toBeLessThan(.08);
    }
    scene.dispose();
});

it('hangs each stocking from a matte black iron hook', () => {
    const scene = room();
    const iron = scene.scene.getObjectByName('stocking-hooks');
    expect(iron.material.color.getHSL({}).l).toBeLessThan(.1);
    expect(iron.material.shininess).toBeLessThan(10);
    const hooks = perStocking(iron), labels = perStocking(scene.scene.getObjectByName('stocking-names'));
    expect(hooks).toHaveLength(5);
    hooks.forEach((hook, i) => {
        // Above its own stocking's name, and no other.
        const x = hook.getCenter(new THREE.Vector3()).x;
        const nearest = labels.map(label => Math.abs(label.getCenter(new THREE.Vector3()).x-x));
        expect(nearest.indexOf(Math.min(...nearest))).toBe(i);
        expect(hook.min.y).toBeGreaterThan(labels[i].min.y);
        expect(hook.max.y-hook.min.y).toBeLessThan(.04);
        expect(hook.min.z).toBeLessThan(1.375);
    });
    scene.dispose();
});

it('keeps the mouse out of sight until it ventures out', () => {
    const scene = room();
    scene.update(audio(-1), null, .05);
    const mouse = scene.scene.children.find(o => o.isGroup && o.children.some(c => c.isGroup) &&
        o.children.some(c => c.isMesh && c.geometry.type === 'TubeGeometry'));
    expect(mouse.visible).toBe(false);
    scene.dispose();
});

it('keeps the lowest boughs above the presents', () => {
    const scene = room();
    const { x, z, boughs } = CHRISTMAS.tree;
    const sprays = scene.scene.children.find(o => o.isInstancedMesh && o.material.alphaTest === .34);
    const matrix = new THREE.Matrix4(), corner = new THREE.Vector3();
    let near = 0;
    for (let i = 0; i < sprays.count; i++) {
        sprays.getMatrixAt(i, matrix);
        const at = new THREE.Vector3().setFromMatrixPosition(matrix);
        if (Math.hypot(at.x-x, at.z-z) > 1.9) continue;
        near++;
        for (const [u, v] of [[-.5,-.5],[.5,-.5],[-.5,.5],[.5,.5]]) {
            expect(corner.set(u, v, 0).applyMatrix4(matrix).y).toBeGreaterThan(boughs-1e-6);
        }
    }
    expect(near).toBeGreaterThan(2000);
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

it('lights the painting over the sideboard in response to the vocal range', () => {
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
