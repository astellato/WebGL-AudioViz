import { it, expect } from 'vitest';
import {
    sunsetDriveDefinition, spectrumEdges, columnLevels, terrainGeometry, roadCenter, roadProfile,
} from '../../scripts/scenes/SunsetDriveScene.js';
import { SUNSET_DRIVE } from '../../scripts/config.js';
import { UnrealBloomOutputPass } from '../../scripts/OutputFusion.js';

function makeScene(context = {}) {
    const renderer = { render() {}, getPixelRatio: () => 1, getSize: (target) => target.set(1280, 720) };
    const scene = sunsetDriveDefinition.create({ renderer, width: 1280, height: 720, pixelRatio: 1, ...context });
    scene.render = () => {};
    scene.activate();
    return scene;
}

function audioOf(level, spectrum = new Float32Array(1024)) {
    return { getAverage: () => level, getSpectrum: () => spectrum };
}

function run(scene, seconds, audio, beats = {}, dt = 1 / 60) {
    for (let i = 0; i < seconds / dt; i++) scene.update(audio, beats, dt);
}

it('spreads the spectrum over log spaced columns that never share a bin', () => {
    const edges = spectrumEdges([2, 420], 64);
    expect(edges).toHaveLength(65);
    expect(edges[0]).toBe(2);
    expect(edges[64]).toBe(420);
    for (let i = 1; i < edges.length; i++) expect(edges[i]).toBeGreaterThan(edges[i - 1]);
    // Low columns are narrow, high ones wide.
    expect(edges[1] - edges[0]).toBeLessThan(edges[64] - edges[63]);
});

it('takes the loudest bin in each column', () => {
    const spectrum = new Float32Array(16);
    spectrum[5] = 0.8;
    spectrum[6] = 0.3;
    const out = columnLevels(spectrum, [0, 4, 8, 16], new Float32Array(3));
    expect(Array.from(out)).toEqual([0, expect.closeTo(0.8, 5), 0]);
});

it('splits every cell along the checkerboard diagonal the shader draws', () => {
    const geometry = terrainGeometry(4, 2, 1, 2);
    const index = geometry.index.array;
    expect(index.length).toBe(4 * 2 * 6);
    const vertex = (i, j) => j * 5 + i;
    // The diagonal's two ends are the corners both triangles of a cell share.
    const shared = (cell) => {
        const corners = Array.from(index.slice(cell * 6, cell * 6 + 6));
        return [...new Set(corners)].filter((v) => corners.filter((w) => w === v).length === 2).sort((a, b) => a - b);
    };
    // Cell (0,0) is even: (0,0) to (1,1). Cell (1,0) is odd: (2,0) to (1,1).
    expect(shared(0)).toEqual([vertex(0, 0), vertex(1, 1)]);
    expect(shared(1)).toEqual([vertex(2, 0), vertex(1, 1)]);
    // Cell (0,1) is odd too: (1,1) to (0,2).
    expect(shared(4)).toEqual([vertex(1, 1), vertex(0, 2)]);
    const position = geometry.getAttribute('position');
    expect(position.getX(0)).toBe(-2);
    expect(position.getZ(0)).toBe(2);
    expect(position.getZ(vertex(0, 2))).toBe(0);
    geometry.dispose();
});

it('keeps the ground half width an even number of cells on every tier', () => {
    for (const tier of [SUNSET_DRIVE.desktop, SUNSET_DRIVE.mobile]) {
        const half = Math.round(SUNSET_DRIVE.halfWidth / tier.cell);
        expect(Math.abs(SUNSET_DRIVE.halfWidth / tier.cell - half)).toBeLessThan(1e-6);
        expect(half % 2).toBe(0);
        expect(tier.rows + 4).toBeLessThan(SUNSET_DRIVE.historyRows);
    }
    expect(SUNSET_DRIVE.nearZ % 2).toBe(0);
    expect(SUNSET_DRIVE.wrap % SUNSET_DRIVE.historyRows).toBe(0);
});

it('wanders the valley floor within its amplitude and repeats with the ground', () => {
    const { amplitude, periods } = SUNSET_DRIVE.slalom;
    let peak = 0;
    for (let row = 0; row < SUNSET_DRIVE.wrap; row++) peak = Math.max(peak, Math.abs(roadCenter(row)));
    expect(peak).toBeGreaterThan(amplitude * 0.6);
    expect(peak).toBeLessThanOrEqual(amplitude + 1e-9);
    // The road repeats where the ground does, so it never tears at the wrap.
    for (const row of [0, 37, 128, 511]) expect(roadCenter(row + SUNSET_DRIVE.wrap)).toBeCloseTo(roadCenter(row), 9);
    for (const period of periods) expect(SUNSET_DRIVE.wrap % period).toBe(0);
});

it('steers the camera down the middle of the wandering floor', () => {
    const scene = makeScene();
    const xs = [];
    // A minute at the speed of silence covers more than one length of the road.
    for (let i = 0; i < 60 * 60; i++) {
        scene.update(audioOf(0), {}, 1 / 60);
        xs.push(scene.camera.position.x);
        const { centre, split } = roadProfile(scene.scroll / scene.cell);
        expect(Math.abs(scene.camera.position.x - centre)).toBeCloseTo(split, 6);
    }
    // It weaves far enough to slalom, and the floor around it is always the flat.
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(SUNSET_DRIVE.valley);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThan(SUNSET_DRIVE.halfWidth);
    scene.dispose();
});

it('chooses a branch by ear before the split, stays on it and rejoins the main route', () => {
    for (const direction of [-1, 1]) {
        const scene = makeScene();
        const [centre, span, offset] = SUNSET_DRIVE.slalom.forks[0];
        scene.bass = direction < 0 ? 1 : 0;
        scene.high = 1 - scene.bass;
        scene.scroll = (centre - span - 1) * scene.cell;
        scene.moveCamera();
        [scene.bass, scene.high] = [scene.high, scene.bass];
        scene.scroll = centre * scene.cell;
        scene.moveCamera();
        expect(scene.camera.position.x).toBeCloseTo(roadCenter(centre) + direction * offset);
        scene.scroll = (centre + span) * scene.cell;
        scene.moveCamera();
        expect(scene.camera.position.x).toBeCloseTo(roadCenter(centre + span));
        scene.dispose();
    }
});

it('narrows the road and leaves clearance around each outcrop on the original path', () => {
    const { slalom, valley } = SUNSET_DRIVE;
    expect(roadProfile(slalom.forks[0][0]).width).toBeLessThan(valley);
    for (const [row, span] of slalom.swerves) {
        const { centre, width } = roadProfile(row);
        expect(Math.abs(centre - roadCenter(row))).toBeGreaterThan(width + slalom.rockRadius);
        expect(roadProfile(row + span).centre).toBeCloseTo(roadCenter(row + span));
    }
});

it('drives on in silence, faster with bass, and writes the music in at the horizon', () => {
    const scene = makeScene();
    run(scene, 1, audioOf(0));
    const idle = scene.speed;
    expect(scene.scroll).toBeGreaterThan(0);
    expect(scene.historyData[scene.written % SUNSET_DRIVE.historyRows * scene.stride]).toBe(0);

    const spectrum = new Float32Array(1024).fill(0.9);
    run(scene, 2, audioOf(1, spectrum));
    expect(scene.speed).toBeGreaterThan(idle * 2);
    const rows = SUNSET_DRIVE.historyRows;
    const newest = (((scene.written % rows) + rows) % rows) * scene.stride;
    expect(scene.historyData[newest]).toBeGreaterThan(200);
    expect(scene.written).toBe(scene.farthestRow());
    scene.dispose();
});

it('records band accents and dips at the horizon without rewriting nearby ridges', () => {
    const scene = makeScene();
    const accent = () => (scene.written % SUNSET_DRIVE.historyRows) * scene.stride + SUNSET_DRIVE.spectrumColumns;
    run(scene, 2, { getAverage: (i) => Number(i < 2) });
    const at = accent();
    const ridge = scene.historyData.slice(at, at + 3);
    expect(ridge[0]).toBeGreaterThan(128);
    expect(ridge[2]).toBe(128);
    run(scene, 0.6, { getAverage: (i) => Number(i >= 4) });
    expect(scene.historyData[accent()]).toBeLessThan(128);
    expect(scene.historyData[accent() + 2]).toBeGreaterThan(128);
    expect(scene.historyData.slice(at, at + 3)).toEqual(ridge);
    scene.dispose();
});

it('wraps the scroll without losing its place in the history', () => {
    const scene = makeScene();
    const span = SUNSET_DRIVE.wrap * scene.cell;
    scene.scroll = span - 0.01;
    scene.written = scene.farthestRow();
    const before = scene.written;
    run(scene, 0.1, audioOf(0));
    expect(scene.scroll).toBeLessThan(span);
    expect(scene.written).toBe(scene.farthestRow());
    expect(scene.written).toBeLessThan(before);
    scene.dispose();
});

it('sends a shockwave in from the horizon on each beat', () => {
    const scene = makeScene();
    const u = scene.uniforms;
    run(scene, 0.2, audioOf(0));
    expect(u.uWaveAmp.value.x).toBe(0);
    scene.update(audioOf(0), { onBeat: true, strength: 0.6 }, 1 / 60);
    expect(u.uWaveAmp.value.x).toBeGreaterThan(0.5);
    const start = u.uWaveZ.value.x;
    expect(start).toBeLessThan(-scene.reach * 0.9);
    run(scene, 0.5, audioOf(0));
    expect(u.uWaveZ.value.x).toBeGreaterThan(start + 20);
    run(scene, 3, audioOf(0));
    expect(u.uWaveAmp.value.x).toBe(0);
    scene.dispose();
});

it('throws a shooting star on a big beat, then waits before the next', () => {
    const scene = makeScene();
    const meteor = scene.uniforms.uMeteor.value;
    run(scene, SUNSET_DRIVE.meteorCooldown + 0.1, audioOf(0));
    scene.update(audioOf(0), { onBeat: true, strength: 0.3 }, 1 / 60);
    expect(meteor.w).toBe(-1);
    scene.update(audioOf(0), { onBeat: true, strength: 1 }, 1 / 60);
    expect(meteor.w).toBeGreaterThanOrEqual(0);
    run(scene, SUNSET_DRIVE.meteorSeconds + 0.1, audioOf(0));
    expect(meteor.w).toBe(-1);
    scene.update(audioOf(0), { onBeat: true, strength: 1 }, 1 / 60);
    expect(meteor.w).toBe(-1);
    scene.dispose();
});

it('keeps the front faces of every cloud bank beyond the terrain', () => {
    const scene = makeScene();
    const clouds = scene.scene.children.find((o) => o.geometry?.isInstancedBufferGeometry);
    const { bank } = clouds.geometry.attributes;
    let nearest = Infinity;
    for (let i = 0; i < bank.count; i++) {
        const width = scene.uniforms.uClouds.value[bank.getZ(i)].z;
        nearest = Math.min(nearest, -bank.getY(i) - width * SUNSET_DRIVE.cloudDepth / 2);
    }
    expect(nearest).toBeGreaterThan(scene.reach);
    expect(nearest).toBeLessThan(SUNSET_DRIVE.cloudRange);
    scene.dispose();
});

it('keeps the same number of cloud banks at every altitude, including above the sun', () => {
    const scene = makeScene();
    const { cloudBanks, clouds, sunElevation, sunRadius, cloudDistance, cameraHeight } = SUNSET_DRIVE;
    const mesh = scene.scene.children.find((o) => o.geometry?.isInstancedBufferGeometry);
    const { bank } = mesh.geometry.attributes;
    const centres = clouds.map(() => new Set());
    for (let i = 0; i < bank.count; i++) centres[bank.getZ(i)].add(bank.getX(i));
    for (const layer of centres) expect(layer.size).toBe(cloudBanks);
    expect(Math.atan2(clouds[0][0] - cameraHeight, cloudDistance[1])).toBeGreaterThan(sunElevation + sunRadius);
    scene.dispose();
});

it('assembles each bank along its middle row, with both horizontal copies in sync', () => {
    const scene = makeScene();
    const mesh = scene.scene.children.find((o) => o.geometry?.isInstancedBufferGeometry);
    const { bank, cell } = mesh.geometry.attributes;
    const slots = scene.cloudSlots.map(() => [[], []]);
    for (let i = 0; i < cell.count; i++) {
        const copy = slots[bank.getW(i)][cell.getZ(i)];
        copy.push({ x: cell.getX(i), y: cell.getY(i), delay: cell.getW(i) });
    }
    for (const [main, repeat] of slots) {
        expect(repeat).toEqual(main);
        const spine = main.filter((c) => c.y === 0.5).sort((a, b) => a.x - b.x);
        expect(spine[0].delay).toBe(0);
        for (let i = 1; i < spine.length; i++) expect(spine[i].delay).toBeGreaterThan(spine[i - 1].delay);
        for (const block of main) {
            if (block.y === 0.5) continue;
            expect(block.delay).toBeGreaterThan(spine.find((c) => c.x === block.x).delay);
        }
        expect(Math.max(...main.map((c) => c.delay)) + 9 * SUNSET_DRIVE.cloudEdgeSeconds)
            .toBeLessThan(SUNSET_DRIVE.cloudLifetime[0] / 2);
    }
    scene.dispose();
});

it('puts at least two layers across the back of the sun, with lower banks drifting faster', () => {
    const { cloudsBehindSun, sunElevation, sunRadius, cloudDistance, cameraHeight } = SUNSET_DRIVE;
    const scene = makeScene();
    const layers = scene.uniforms.uClouds.value;
    const crossing = layers.slice(0, cloudsBehindSun).filter((layer) =>
        Math.atan2(layer.x - cameraHeight, cloudDistance[1]) < sunElevation + sunRadius);
    expect(crossing.length).toBeGreaterThanOrEqual(2);
    expect(cloudsBehindSun).toBeLessThan(layers.length);
    for (const [i, layer] of layers.entries()) {
        if (i > 0) {
            const farther = layers[i - 1];
            expect(layer.x + 2 * layer.y).toBeLessThan(farther.x + 2 * farther.y);
            expect(layer.w).toBeGreaterThan(farther.w);
        }
    }
    scene.dispose();
});

function activeClouds(scene) {
    return scene.cloudSlots.filter(({ motion }) => motion.z > 0 && scene.clock < motion.x + motion.w);
}

it('spawns more, larger and faster banks at heights matching the active band', () => {
    for (let band = 0; band < 6; band++) {
        const scene = makeScene();
        run(scene, 1, { getAverage: (i) => Number(i === band) });
        const banks = activeClouds(scene);
        const at = (i) => banks.filter(({ layer }) => layer === i);
        const peak = SUNSET_DRIVE.clouds.length - 1 - 2 * band;
        const shoulder = peak === 0 ? 1 : peak - 1;
        const quiet = peak === 0 ? SUNSET_DRIVE.clouds.length - 1 : 0;
        expect(at(peak).length).toBeGreaterThan(at(shoulder).length);
        expect(at(shoulder).length).toBeGreaterThan(at(quiet).length);
        expect(at(peak)[0].motion.y).toBeGreaterThan(at(shoulder)[0].motion.y);
        expect(at(peak)[0].motion.z).toBeGreaterThan(at(shoulder)[0].motion.z);
        scene.dispose();
    }
});

it('uses signal strength for new banks without changing the speed or size of live ones', () => {
    const scene = makeScene();
    run(scene, 1, { ...audioOf(0.5), getRelativeTotal: () => 0.1 });
    const soft = activeClouds(scene);
    const initial = soft.map(({ motion }) => motion.clone());
    run(scene, 1, { ...audioOf(0.5), getRelativeTotal: () => 0.9 });
    expect(activeClouds(scene).length).toBeGreaterThan(soft.length);
    run(scene, 1, audioOf(1));
    expect(activeClouds(scene)).toHaveLength(SUNSET_DRIVE.clouds.length * SUNSET_DRIVE.cloudBanks);
    run(scene, 2, audioOf(0));
    expect(soft.map(({ motion }) => motion)).toEqual(initial);
    run(scene, SUNSET_DRIVE.cloudLifetime[1], audioOf(0));
    expect(activeClouds(scene)).toHaveLength(0);
    run(scene, 1, audioOf(1));
    expect(soft[0].motion.z).toBeGreaterThan(initial[0].z);
    expect(soft[0].motion.y).toBeGreaterThan(initial[0].y);
    scene.dispose();
});

it('turns the sun rays faster with the mids', () => {
    const quiet = makeScene();
    const busy = makeScene();
    run(quiet, 1, audioOf(0));
    run(busy, 1, audioOf(1));
    expect(quiet.uniforms.uRays.value).toBeGreaterThan(0);
    expect(quiet.uniforms.uRays.value).toBeLessThan(1);
    expect(busy.uniforms.uRays.value).toBeGreaterThan(quiet.uniforms.uRays.value * 1.5);
    quiet.dispose();
    busy.dispose();
});

it('eases into a new palette', () => {
    const scene = makeScene();
    const line = scene.uniforms.uLine.value;
    const start = line.getHex();
    scene.setVariant(1);
    scene.update(audioOf(0), {}, 1 / 60);
    expect(line.getHex()).not.toBe(start);
    run(scene, 6, audioOf(0));
    expect(line.getHexString()).toBe(SUNSET_DRIVE.variants[1].line.slice(1));
    scene.dispose();
});

it('draws no more pixels than the budget and widens the lens on a tall screen', () => {
    const wide = makeScene({ width: 3840, height: 2160 });
    const p = wide.postProcess;
    expect(p.width * p.height * p.pixelRatio ** 2).toBeLessThanOrEqual(SUNSET_DRIVE.desktop.pixels * 1.001);
    const tall = makeScene({ width: 720, height: 1280 });
    expect(tall.camera.fov).toBeGreaterThan(wide.camera.fov);
    wide.dispose();
    tall.dispose();
});

it('draws solid cloud boxes into the depth buffer before the far-plane sky', () => {
    const scene = makeScene();
    const clouds = scene.scene.children.find((o) => o.geometry?.isInstancedBufferGeometry);
    const sky = scene.scene.children.find((o) => o.isMesh && o !== scene.terrain && o !== clouds);
    expect(clouds.renderOrder).toBeLessThan(sky.renderOrder);
    expect(clouds.material.transparent).toBe(false);
    expect(clouds.material.depthTest).toBe(true);
    expect(clouds.material.depthWrite).toBe(true);
    clouds.geometry.computeBoundingBox();
    const { min, max } = clouds.geometry.boundingBox;
    expect(max.z).toBeGreaterThan(min.z);
    expect(sky.renderOrder).toBeGreaterThan(scene.terrain.renderOrder);
    expect(sky.material.depthTest).toBe(true);
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.vertexShader.replace(/\s+/g, '')).toContain('gl_Position=vec4(position.xy,1.0,1.0)');
    // The finish pass draws to the screen with no depth to test against.
    expect(scene.finish.material.vertexShader.replace(/\s+/g, '')).toContain('gl_Position=vec4(position.xy,0.0,1.0)');
    scene.dispose();
});

it('converts for output in the bloom pass, not an OutputPass, and ends with the finish', () => {
    const scene = makeScene();
    const passes = scene.postProcess.composer.passes;
    expect(passes.at(-1)).toBe(scene.finish);
    expect(passes.some((pass) => pass.isOutputPass)).toBe(false);
    expect(passes.filter((pass) => pass instanceof UnrealBloomOutputPass)).toHaveLength(1);
    scene.dispose();
});

it('frees the spectrum history and road texture', () => {
    const scene = makeScene();
    let freed = false;
    scene.history.addEventListener('dispose', () => { freed = true; });
    let roadFreed = false;
    scene.road.addEventListener('dispose', () => { roadFreed = true; });
    scene.dispose();
    expect(freed).toBe(true);
    expect(roadFreed).toBe(true);
});
