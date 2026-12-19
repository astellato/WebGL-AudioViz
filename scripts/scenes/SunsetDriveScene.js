/*
    SunsetDriveScene.js - a drive down a low-poly valley into a setting sun.

    The ground is a dense lattice of triangles rolling toward the camera, and the
    floor of the valley wanders left and right with it, so the camera can steer
    along that path and slalom between the slopes. The live spectrum is written
    into the mountains at the horizon and rolls in with them, bass speeds the
    drive up, and each beat sends a ripple in from the
    horizon. Cloud banks assemble edge by edge, bass low over the road and
    treble high in the sky. They drift past a sun whose
    corona breathes with the bass and whose thin rays turn with the mids; the
    treble sets the stars twinkling and the biggest hits throw a shooting star.
    The shaders live in shaders/SunsetDrive.js.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { AUDIO_LEVELS, SUNSET_DRIVE as drive } from '../config.js';
import { clamp } from '../Utils.js';
import {
    terrainVertex, terrainFragment, skyVertex, skyFragment, cloudVertex, cloudFragment, driveFinish,
} from '../shaders/SunsetDrive.js';

const ease = (dt, seconds) => -Math.expm1(-dt / seconds);

const TAU = 2 * Math.PI;

/**
 * The main heading, before forks and evasive turns.
 */
function roadCenter(row) {
    const { amplitude, weights, periods, phase } = drive.slalom;
    return amplitude * (weights[0] * Math.sin(TAU * row / periods[0])
        + weights[1] * Math.sin(TAU * row / periods[1] + phase));
}

// Zero slope at both ends so the two tracks meet without a kink.
function bend(row, [centre, span, offset]) {
    const t = (row - centre) / span;
    return Math.abs(t) < 1 ? offset * (0.5 + 0.5 * Math.cos(Math.PI * t)) : 0;
}

function roadProfile(row) {
    const { forks, sweeps, swerves, narrowWidth } = drive.slalom;
    let centre = roadCenter(row), split = 0, rock = 0;
    for (const sweep of sweeps) centre += bend(row, sweep);
    for (const fork of forks) split += bend(row, fork);
    for (const turn of swerves) {
        const shift = bend(row, turn);
        centre += shift * drive.slalom.dodge;
        // A short outcrop on the original line, inside a longer evasive turn.
        rock += shift;
    }
    const pinch = 0.5 + 0.5 * Math.sin(TAU * row / 256);
    const width = THREE.MathUtils.lerp(drive.valley, narrowWidth, Math.max(pinch ** 3, Math.min(1, split / 8)));
    return { centre, split, width, rock };
}

// Bake the road once. Both branches are present before the music chooses one.
function roadTexture() {
    const data = new Float32Array(4 * drive.wrap);
    for (let row = 0; row < drive.wrap; row++) {
        const { centre, split, width, rock } = roadProfile(row);
        data.set([centre, split, width, rock], 4 * row);
    }
    const texture = new THREE.DataTexture(data, 1, drive.wrap, THREE.RGBAFormat, THREE.FloatType);
    texture.needsUpdate = true;
    return texture;
}

// Uniform name for each colour of a variant.
const COLORS = {
    uSkyTop: (v) => v.sky[0], uSkyMid: (v) => v.sky[1], uHorizon: (v) => v.sky[2],
    uSunTop: (v) => v.sun[0], uSunBottom: (v) => v.sun[1], uGlow: (v) => v.glow,
    uLine: (v) => v.line, uHot: (v) => v.hot, uFillLow: (v) => v.fill[0], uFillHigh: (v) => v.fill[1],
    uCloudShade: (v) => v.cloud,
};

/** Log spaced FFT bin edges for each spectrum column; every column gets at least one bin. */
function spectrumEdges([low, high], columns) {
    const edges = [];
    for (let i = 0; i <= columns; i++) {
        const edge = Math.round(low * (high / low) ** (i / columns));
        edges.push(i === 0 ? edge : Math.max(edge, edges[i - 1] + 1));
    }
    return edges;
}

/** The loudest bin in each column, so a single strong partial still raises a ridge. */
function columnLevels(spectrum, edges, out) {
    for (let i = 0; i < out.length; i++) {
        let level = 0;
        for (let b = edges[i]; b < edges[i + 1] && b < spectrum.length; b++) level = Math.max(level, spectrum[b]);
        out[i] = level;
    }
    return out;
}

/**
 * The ground lattice: `columns` cells across, `rows` deep, starting `nearZ` rows
 * behind the camera. Each cell is split along the diagonal that alternates like a
 * checkerboard; the fragment shader draws the same diagonals.
 */
function terrainGeometry(columns, rows, cell, nearZ) {
    const half = columns * cell / 2;
    const positions = new Float32Array((columns + 1) * (rows + 1) * 3);
    for (let j = 0, at = 0; j <= rows; j++) {
        for (let i = 0; i <= columns; i++, at += 3) {
            positions[at] = -half + i * cell;
            positions[at + 2] = (nearZ - j) * cell;
        }
    }
    const index = [];
    const vertex = (i, j) => j * (columns + 1) + i;
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < columns; i++) {
            const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
            // Wound counter-clockwise seen from above, so the faces point up.
            if ((i + j) % 2 === 0) index.push(a, b, d, a, d, c);
            else index.push(a, b, c, b, d, c);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(index);
    return geometry;
}

// Each axis-aligned bank shares a centre so the whole formation wraps together.
function cloudGeometry(slots) {
    const banks = [], cells = [];
    let seed = 42;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const spacing = 2 * drive.cloudRange / drive.cloudBanks;
    const [near, far] = drive.cloudDistance;
    for (let layer = 0; layer < drive.clouds.length; layer++) {
        for (let i = 0; i < drive.cloudBanks; i++) {
            const x = (i + random()) * spacing - drive.cloudRange;
            const z = -(near + random() * (far - near));
            // Stagger spawn checks so a chord doesn't fill the sky in one frame.
            const phase = random();
            const slot = slots.length;
            slots.push({
                layer,
                threshold: ((i + 2 * layer) % drive.cloudBanks + phase) / drive.cloudBanks,
                next: phase * drive.cloudSpawnInterval,
                motion: new THREE.Vector4(0, 0, 0, THREE.MathUtils.lerp(...drive.cloudLifetime, phase)),
            });
            const columns = 3 * (1 + Math.floor(3 * random()));
            let crest;
            for (let column = 0; column < columns; column++) {
                // Neighbouring groups of three have a common crest, with a
                // few extra blocks along the top and the underside.
                if (column % 3 === 0) crest = random();
                const top = crest + 0.4 * random() > 1 ? 1 : 0;
                const bottom = random() < 0.32 ? -1 : 0;
                for (let row = bottom; row <= top; row++) {
                    // Build along the spine, with the blocks above and below one step behind.
                    const delay = (column + Math.abs(row)) * drive.cloudStagger * drive.cloudEdgeSeconds;
                    // Draw the adjacent repeat too, so solid banks can cross
                    // the wrap on wide screens in the same stage of construction.
                    for (let repeat = 0; repeat <= 1; repeat++) {
                        banks.push(x, z, layer, slot);
                        cells.push(column - (columns - 1) / 2, row + 0.5, repeat, delay);
                    }
                }
            }
        }
    }
    const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry());
    geometry.setAttribute('bank', new THREE.InstancedBufferAttribute(new Float32Array(banks), 4));
    geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 4));
    geometry.instanceCount = geometry.attributes.bank.count;
    return geometry;
}

class SunsetDriveScene extends ThreeVisualizer {
    constructor(context) {
        super({ ...sunsetDriveDefinition, renderer: context.renderer, context });
        this.tier = context.platformMobile ? drive.mobile : drive.desktop;
        this.columns = Math.round(2 * drive.halfWidth / this.tier.cell);
        this.cell = 2 * drive.halfWidth / this.columns;
        this.reach = this.tier.rows * this.cell;

        this.clock = 0;
        this.scroll = 0;
        this.speed = drive.idleSpeed;
        this.bass = this.mid = this.high = 0;
        this.contour = new THREE.Vector3();
        this.baseline = new THREE.Vector3();
        this.bands = new Float32Array(AUDIO_LEVELS);
        this.pulse = this.swell = 0;
        this.frameTime = 1 / 60;
        this.scale = 1;

        this.edges = spectrumEdges(drive.spectrumBins, drive.spectrumColumns);
        this.heard = new Float32Array(drive.spectrumColumns);
        this.levels = new Float32Array(drive.spectrumColumns);
        this.road = roadTexture();
        this.fork = null;
        this.branch = 1;
        // Three extra texels per row hold signed bass/mid/treble accents.
        this.stride = drive.spectrumColumns + 3;
        this.historyData = new Uint8Array(this.stride * drive.historyRows);
        for (let end = this.stride; end <= this.historyData.length; end += this.stride) {
            this.historyData.fill(128, end - 3, end);
        }
        this.history = new THREE.DataTexture(this.historyData, this.stride, drive.historyRows,
            THREE.RedFormat, THREE.UnsignedByteType);
        this.history.minFilter = this.history.magFilter = THREE.LinearFilter;
        this.history.needsUpdate = true;
        this.written = this.farthestRow();

        this.waveAge = [Infinity, Infinity, Infinity, Infinity];
        this.nextWave = 0;
        this.meteorWait = drive.meteorCooldown;
        this.meteorAge = -1;

        this.target = {};
        const uniforms = {
            uHistory: { value: this.history },
            uRoad: { value: this.road },
            uScroll: { value: 0 }, uShift: { value: 0 }, uCell: { value: this.cell }, uSwell: { value: 0 },
            uWaveZ: { value: new THREE.Vector4(-1e4, -1e4, -1e4, -1e4) }, uWaveAmp: { value: new THREE.Vector4() },
            uEye: { value: new THREE.Vector3() },
            uFogNear: { value: drive.fog[0] * this.reach }, uFogFar: { value: drive.fog[1] * this.reach },
            uView: { value: new THREE.Matrix3() }, uLens: { value: new THREE.Vector2(1, 1) },
            uRays: { value: 0 },
            uClouds: { value: drive.clouds.map((layer) => new THREE.Vector4(...layer)) },
            uMeteor: { value: new THREE.Vector4(0, 0, 0, -1) },
            uSunElevation: { value: drive.sunElevation }, uSunRadius: { value: drive.sunRadius },
            uTime: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uHigh: { value: 0 }, uPulse: { value: 0 },
        };
        for (const name of Object.keys(COLORS)) {
            uniforms[name] = { value: new THREE.Color() };
            this.target[name] = new THREE.Color();
        }
        this.uniforms = uniforms;
        this.applyVariant(this.variants[0]);
        for (const name of Object.keys(COLORS)) uniforms[name].value.copy(this.target[name]);

        this.camera.near = 0.1;
        this.camera.far = Math.max(this.reach, drive.cloudRange) * 1.5;
        this.fit(context.width || 1, context.height || 1, context.pixelRatio || 1);
    }

    configurePostProcess(handler) {
        handler.addRenderPass(this.scene, this.camera);
        handler.addUnrealBloomOutputPass(0.38, 0.45, 0.72);
        this.finish = new ShaderPass(driveFinish);
        this.finish.uniforms.uResolution.value = new THREE.Vector2(1, 1);
        handler.addPass(this.finish);
    }

    build() {
        // Drawn on the far plane: the depth test then skips every pixel the
        // terrain covers, which is most of the bottom half of the screen.
        const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            uniforms: this.uniforms, vertexShader: skyVertex, fragmentShader: skyFragment,
            depthWrite: false,
        }));
        sky.renderOrder = 2;
        this.cloudSlots = [];
        const geometry = cloudGeometry(this.cloudSlots);
        this.uniforms.uCloudMotion = { value: this.cloudSlots.map((slot) => slot.motion) };
        const clouds = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
            uniforms: this.uniforms, vertexShader: cloudVertex, fragmentShader: cloudFragment,
        }));
        clouds.renderOrder = 1;
        this.terrain = new THREE.Mesh(
            terrainGeometry(this.columns, this.tier.rows, this.cell, drive.nearZ),
            new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: terrainVertex, fragmentShader: terrainFragment }),
        );
        for (const mesh of [sky, this.terrain, clouds]) {
            mesh.frustumCulled = false; // Placed by their shaders.
            this.scene.add(mesh);
        }
    }

    applyVariant(variant) {
        const v = variant || this.variants[0];
        for (const [name, pick] of Object.entries(COLORS)) this.target[name].set(pick(v));
    }

    /** The farthest ground row the mesh can show at the current scroll. */
    farthestRow() {
        return this.tier.rows - drive.nearZ + 2 * Math.floor(this.scroll / (2 * this.cell)) + 1;
    }

    /** Write the current spectrum into every ground row that came into view since the last frame. */
    recordRows() {
        const far = this.farthestRow();
        const rows = drive.historyRows;
        const columns = drive.spectrumColumns;
        if (far - this.written > rows) this.written = far - rows;
        while (this.written < far) {
            this.written++;
            const at = (((this.written % rows) + rows) % rows) * this.stride;
            for (let i = 0; i < columns; i++) this.historyData[at + i] = Math.round(255 * this.levels[i]);
            // Snapshot broad swells alongside the fine spectrum.
            for (let i = 0; i < 3; i++) {
                const accent = clamp(this.contour.getComponent(i), -1, 1);
                this.historyData[at + columns + i] = 128 + Math.round(127 * accent);
            }
            this.history.needsUpdate = true;
        }
    }

    listen(audio, dt) {
        const spectrum = audio.getSpectrum ? audio.getSpectrum() : null;
        if (spectrum && spectrum.length) columnLevels(spectrum, this.edges, this.heard);
        else this.heard.fill(0);
        for (let i = 0; i < this.levels.length; i++) {
            const seconds = this.heard[i] > this.levels[i] ? 1 / drive.spectrumRise : 1 / drive.spectrumFall;
            this.levels[i] += (this.heard[i] - this.levels[i]) * ease(dt, seconds);
        }
        const bands = this.bands;
        for (let i = 0; i < bands.length; i++) bands[i] = audio.getAverage(i);
        const k = ease(dt, drive.bandSeconds);
        this.bass += ((bands[0] + bands[1]) / 2 - this.bass) * k;
        this.mid += ((bands[2] + bands[3]) / 2 - this.mid) * k;
        this.high += ((bands[4] + bands[5]) / 2 - this.high) * k;
        this.contour.set(this.bass, this.mid, this.high);
        this.baseline.lerp(this.contour, ease(dt, drive.contourSeconds));
        this.contour.sub(this.baseline).multiplyScalar(3);
    }

    spawnClouds(audio) {
        const total = audio.getRelativeTotal?.() ?? this.bands.reduce((sum, v) => sum + v, 0) / AUDIO_LEVELS;
        const last = drive.clouds.length - 1;
        for (const slot of this.cloudSlots) {
            if (this.clock < slot.next) continue;
            // Spread six bands over eleven heights, blending neighbours in between.
            const band = (last - slot.layer) * (AUDIO_LEVELS - 1) / last;
            const lo = Math.floor(band), hi = Math.ceil(band);
            const level = THREE.MathUtils.lerp(this.bands[lo], this.bands[hi], band - lo);
            const density = THREE.MathUtils.lerp(level, total, drive.cloudTotalMix);
            if (density < slot.threshold) {
                slot.next = this.clock + drive.cloudSpawnInterval;
                continue;
            }
            // Snapshot the wind and scale once. Only age changes until expiry.
            const wind = drive.clouds[slot.layer][3] + drive.cloudWind * level * level;
            const size = THREE.MathUtils.lerp(...drive.cloudScale, level);
            slot.motion.set(this.clock, wind, size, slot.motion.w);
            slot.next = this.clock + slot.motion.w;
        }
    }

    onBeat(strength) {
        const s = Math.min(1, Math.max(0.35, strength || 0));
        this.pulse = Math.max(this.pulse, s);
        this.waveAge[this.nextWave] = 0;
        this.uniforms.uWaveAmp.value.setComponent(this.nextWave, s);
        this.nextWave = (this.nextWave + 1) % 4;
        if (s >= drive.meteorStrength && this.meteorWait <= 0 && this.meteorAge < 0) {
            this.meteorAge = 0;
            this.meteorWait = drive.meteorCooldown;
            const across = (Math.random() * 2 - 1) * 0.8;
            // Fall away from the middle of the sky, so it never streaks across the sun.
            const heading = across > 0 ? -0.35 - Math.random() * 0.5 : -Math.PI + 0.35 + Math.random() * 0.5;
            this.uniforms.uMeteor.value.set(across, 0.35 + Math.random() * 0.25, heading, 0);
        }
    }

    moveWaves(dt) {
        const { uWaveZ, uWaveAmp } = this.uniforms;
        for (let i = 0; i < 4; i++) {
            this.waveAge[i] += dt;
            const age = this.waveAge[i];
            const z = -this.reach + drive.nearZ * this.cell + drive.waveSpeed * age;
            uWaveZ.value.setComponent(i, Number.isFinite(age) ? z : -1e4);
            if (age > drive.waveSeconds || z > 8) uWaveAmp.value.setComponent(i, 0);
            else uWaveAmp.value.setComponent(i, uWaveAmp.value.getComponent(i) * Math.exp(-dt / drive.waveSeconds));
        }
    }

    moveMeteor(dt) {
        this.meteorWait -= dt;
        if (this.meteorAge < 0) return;
        this.meteorAge += dt / drive.meteorSeconds;
        if (this.meteorAge >= 1) this.meteorAge = -1;
        this.uniforms.uMeteor.value.w = this.meteorAge;
    }

    onUpdate(audio, beats, dt) {
        const u = this.uniforms;
        this.clock += dt;
        this.listen(audio, dt);
        this.pulse *= Math.exp(-dt / drive.pulseSeconds);
        if (beats && beats.onBeat) this.onBeat(beats.strength);
        this.swell += (this.pulse - this.swell) * ease(dt, 0.12);
        this.moveWaves(dt);
        this.moveMeteor(dt);

        const speed = drive.idleSpeed + drive.bassSpeed * this.bass + drive.beatSpeed * this.pulse;
        this.speed += (speed - this.speed) * ease(dt, drive.speedSeconds);
        this.scroll += this.speed * dt;
        // Wrap so the floats stay precise. The history and noise repeat over the same span.
        const span = drive.wrap * this.cell;
        if (this.scroll >= span) {
            this.scroll -= span;
            this.written -= drive.wrap;
        }
        this.recordRows();

        u.uScroll.value = this.scroll;
        u.uShift.value = this.scroll % (2 * this.cell);
        u.uSwell.value = this.swell;
        u.uTime.value = this.clock;
        u.uBass.value = this.bass;
        u.uMid.value = this.mid;
        u.uHigh.value = this.high;
        u.uPulse.value = this.pulse;
        this.spawnClouds(audio);
        // The sun's rays turn faster with the mids; one whole turn of the spokes is
        // an integer offset, so wrapping at 1 never jumps.
        u.uRays.value = (u.uRays.value + dt * (drive.rays.spin + drive.rays.spinMid * this.mid)) % 1;
        const blend = ease(dt, 0.8);
        for (const name of Object.keys(COLORS)) u[name].value.lerp(this.target[name], blend);

        this.finish.uniforms.uChroma.value = 0.003 * this.swell;
        this.finish.uniforms.uTime.value = this.clock % 100;

        this.moveCamera();
        this.keepUp(dt);
    }

    moveCamera() {
        const t = this.clock;
        const { slalom } = drive;
        // The floor wanders with the ground, so riding its middle keeps the drive
        // off the slopes that grow on either side of it.
        const row = this.scroll / this.cell;
        const aheadRow = row + slalom.lookAhead / this.cell;
        // Commit before the gaze reaches the fork. Never swap tracks mid-turn.
        const fork = slalom.forks.find(([centre, span]) => aheadRow >= centre - span && row <= centre + span);
        if (fork && fork !== this.fork) {
            this.branch = this.bass === this.high ? -this.branch : this.bass > this.high ? -1 : 1;
        }
        this.fork = fork;
        const here = roadProfile(row), next = roadProfile(aheadRow);
        const x = here.centre + this.branch * here.split;
        const ahead = next.centre + this.branch * next.split;
        const { camera } = this;
        camera.position.set(x, drive.cameraHeight + 0.1 * this.bass + 0.06 * Math.sin(t * 0.37), 0);
        camera.lookAt(THREE.MathUtils.lerp(x, ahead, slalom.steer), drive.cameraHeight * 0.8, -slalom.lookAhead);
        // Lean into the bend, like a car.
        camera.rotateZ(-clamp((ahead - x) * slalom.bank, -slalom.maxBank, slalom.maxBank));
        camera.updateMatrixWorld();
        this.uniforms.uEye.value.copy(camera.position);
        this.uniforms.uView.value.setFromMatrix4(camera.matrixWorld);
    }

    onResize(width, height, pixelRatio) { this.fit(width, height, pixelRatio); }

    /** Fit the lens to the screen and the buffers to the pixel budget. */
    fit(width, height, pixelRatio) {
        this.frame = [width, height, pixelRatio];
        const aspect = width / height;
        // Widen the lens on a tall screen so the sun and the valley both stay in.
        const tangent = Math.tan(drive.cameraFov * Math.PI / 360) * Math.max(1, Math.min(1.6, 1 / aspect));
        this.camera.fov = 2 * Math.atan(tangent) * 180 / Math.PI;
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
        this.uniforms.uLens.value.set(tangent * aspect, tangent);

        const budget = Math.sqrt(this.tier.pixels / (width * height * pixelRatio ** 2));
        const ratio = pixelRatio * Math.min(1, budget) * this.scale;
        this.postProcess.setSize(width, height, ratio);
        this.finish.uniforms.uResolution.value.set(width * ratio, height * ratio);
    }

    // Trade sharpness for speed when the GPU cannot keep up.
    keepUp(dt) {
        this.frameTime += (dt - this.frameTime) * ease(dt, 1.2);
        if (this.frameTime < drive.slowFrameSeconds || this.scale <= drive.minScale) return;
        this.scale = Math.max(drive.minScale, this.scale * 0.85);
        this.frameTime = 1 / 60;
        this.fit(...this.frame);
    }

    onDispose() {
        this.history.dispose();
        this.road.dispose();
    }
}

const sunsetDriveDefinition = {
    id: 'sunset-drive', name: 'Sunset Drive', variants: drive.variants,
    create: (context) => new SunsetDriveScene(context),
};

export { sunsetDriveDefinition, SunsetDriveScene, spectrumEdges, columnLevels, terrainGeometry, roadCenter, roadProfile };
