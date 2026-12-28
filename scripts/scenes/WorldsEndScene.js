/*
    WorldsEndScene.js - a black sphere at the bottom of a folded net that comes
    undone into loose chevrons the farther it spreads. WorldsEndMotion decides
    where the camera is and what the folds hear; the shader does the folding.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { WorldsEndMotion, buildArms, CHANNELS } from './WorldsEndMotion.js';
import { AUDIO_LEVELS, WORLDS_END as end } from '../config.js';
import { netVertex, netFragment, orbVertex, orbFragment } from '../shaders/WorldsEnd.js';

const AHEAD = new THREE.Vector3(0, 0, -1);

function buildNet() {
    const position = [], fold = [], stride = [], index = [];
    for (const arm of buildArms()) {
        const first = stride.length, across = arm.columns.length;
        for (let ring = 0; ring <= end.rings; ring++) {
            arm.columns.forEach(({ angle, column, near, far, along }, i) => {
                position.push(ring, angle, column);
                fold.push(near, far, along, arm.lift);
                stride.push(arm.stride);
                if (!ring || !i) return;
                const d = first + ring*across + i, c = d-1, b = d-across, a = b-1;
                index.push(a, b, c, b, d, c);
            });
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('fold', new THREE.Float32BufferAttribute(fold, 4));
    geometry.setAttribute('stride', new THREE.Float32BufferAttribute(stride, 1));
    geometry.setIndex(index);
    return geometry;
}

class WorldsEndScene extends ThreeVisualizer {
    constructor(context) {
        super({ ...worldsEndDefinition, renderer: context.renderer, context });
        this.motion = new WorldsEndMotion();
        this.history = new THREE.DataTexture(this.motion.history, CHANNELS, end.history.samples,
            THREE.RedFormat, THREE.FloatType);
        this.uniforms = {
            paper: { value: new THREE.Color() }, ink: { value: new THREE.Color() }, orb: { value: new THREE.Color() },
            uPen: { value: 1 }, uStroke: { value: 0 }, uQuiet: { value: 1 }, uRelief: { value: 1 }, uLoose: { value: 0 }, uTwist: { value: new THREE.Vector2() },
            uHistory: { value: this.history }, uNewest: { value: 0 },
            uShift: { value: 0 }, uFlow: { value: 0 }, uTurn: { value: this.motion.rings.angles },
        };
        this.scene.background = this.uniforms.paper.value;
        this.shorterSide = 1;
        this.toSphere = new THREE.Vector3();
        this.aside = new THREE.Quaternion();
        this.applyVariant(this.variants[0]);
        this.onResize(context.width || 1, context.height || 1, context.pixelRatio || 1);
    }

    configurePostProcess(handler) {
        // Thin lines shimmer without multisampling. Both buffers, as the
        // composer may hand either to the render pass.
        handler.composer.renderTarget1.samples = handler.composer.renderTarget2.samples = 4;
        handler.addRenderPass(this.scene, this.camera);
        handler.addOutputPass();
    }

    applyVariant({ paper, ink, orb, loose, stroke, pen, relief, quiet, twist }) {
        const { uniforms } = this;
        for (const [key, value] of Object.entries({ paper, ink, orb })) uniforms[key].value.set(value);
        uniforms.uLoose.value = loose;
        uniforms.uStroke.value = stroke;
        uniforms.uRelief.value = relief;
        uniforms.uQuiet.value = quiet;
        uniforms.uTwist.value.set(...twist);
        this.pen = pen;
        this.sizePen();
    }

    build() {
        const { uniforms } = this;
        const { surface } = end;
        const net = new THREE.Mesh(buildNet(), new THREE.ShaderMaterial({
            vertexShader: netVertex, fragmentShader: netFragment, uniforms, side: THREE.DoubleSide,
            defines: {
                BANDS: AUDIO_LEVELS.toFixed(1), SAMPLES: end.history.samples.toFixed(1),
                DELAY: (end.history.secondsPerRing*end.history.rate).toFixed(4),
                RINGS: end.rings.toFixed(1), RING_LINES: this.motion.rings.count, START: surface.start.toFixed(4), GROWTH: surface.growth.toFixed(4),
                NEAR_ZIG: end.zigzag.near.toFixed(4), FAR_ZIG: end.zigzag.far.toFixed(4),
                // surfaceHeight() in WorldsEndMotion.js
                'SURFACE(r)': `(${surface.base.toFixed(4)} + ${surface.well.toFixed(4)}*(1. - 1./(r)) + ${surface.bowl.toFixed(5)}*(r)*(r))`,
            },
        }));
        net.frustumCulled = false;      // its positions are grid coordinates
        this.orb = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), new THREE.ShaderMaterial({
            vertexShader: orbVertex, fragmentShader: orbFragment, uniforms,
        }));
        this.scene.add(net, this.orb);
    }

    onResize(width, height, pixelRatio) {
        const { camera } = this, { fov, minAcross } = end.camera;
        // Upright screens open the view until it is wide enough for the sphere.
        const up = Math.tan(THREE.MathUtils.degToRad(fov/2));
        const across = Math.tan(THREE.MathUtils.degToRad(minAcross/2));
        camera.fov = 2*THREE.MathUtils.radToDeg(Math.atan(Math.max(up, across/camera.aspect)));
        camera.near = .1;
        camera.far = 300;
        camera.updateProjectionMatrix();
        this.shorterSide = Math.min(width, height)*pixelRatio;
        this.sizePen();
    }

    // Half a line's width: the two faces that meet there ink a half each.
    sizePen() {
        this.uniforms.uPen.value = Math.max(.6, this.pen*this.shorterSide);
    }

    onUpdate(audio, beats, dt) {
        const { motion, camera, uniforms } = this;
        motion.advance(audio, beats, dt);
        this.history.needsUpdate = true;
        uniforms.uNewest.value = motion.newest;
        uniforms.uShift.value = Math.floor(motion.flow);
        uniforms.uFlow.value = motion.flow - uniforms.uShift.value;
        this.orb.scale.setScalar(1 + end.swell*motion.bass);
        camera.position.set(...motion.position);
        camera.lookAt(0, 0, 0);
        camera.rotateZ(motion.roll);
        // Turn away until the sphere stands at its place in the picture.
        const [x, y] = motion.frame, up = Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
        this.toSphere.set(x*up*camera.aspect, y*up, -1).normalize();
        camera.quaternion.multiply(this.aside.setFromUnitVectors(this.toSphere, AHEAD));
    }

    onDispose() {
        this.history.dispose();
    }
}

const worldsEndDefinition = {
    id: 'worlds-end', name: "World's End", variants: end.variants,
    create: context => new WorldsEndScene(context),
};

export { worldsEndDefinition };
