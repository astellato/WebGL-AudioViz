/*
    RectGrooveScene.js - an outlined lattice of cubes that the music pulls out
    into long sliding bars, seen from a corner. RectGrooveMotion decides where
    every box is; this draws them all in one instanced call.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { RectGrooveMotion } from './RectGrooveMotion.js';
import { RECT_GROOVE as groove } from '../config.js';
import { grooveVertex, grooveFragment } from '../shaders/RectGroove.js';

class RectGrooveScene extends ThreeVisualizer {
    constructor(context) {
        super({ ...rectGrooveDefinition, renderer: context.renderer, context });
        this.motion = new RectGrooveMotion();
        this.uniforms = {
            low: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, high: { value: new THREE.Color() },
            hot: { value: new THREE.Color() }, paper: { value: new THREE.Color() },
            uPen: { value: 1 }, uDepth: { value: new THREE.Vector2() },
        };
        this.scene.background = this.uniforms.paper.value;
        this.applyVariant(this.variants[0]);
        this.onResize(context.width || 1, context.height || 1, context.pixelRatio || 1);
    }

    configurePostProcess(handler) {
        // Thin outlines shimmer without multisampling. Both buffers, as the
        // composer may hand either to the render pass.
        handler.composer.renderTarget1.samples = handler.composer.renderTarget2.samples = 4;
        handler.addRenderPass(this.scene, this.camera);
        handler.addUnrealBloomOutputPass(...groove.bloom);
    }

    applyVariant({ low, mid, high, hot, paper }) {
        for (const [key, value] of Object.entries({ low, mid, high, hot, paper })) this.uniforms[key].value.set(value);
    }

    build() {
        const { motion } = this;
        const box = new THREE.BoxGeometry(2, 2, 2);
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setIndex(box.index);
        geometry.setAttribute('position', box.attributes.position);
        geometry.setAttribute('normal', box.attributes.normal);
        geometry.instanceCount = motion.count;
        this.moving = [['center', motion.centers, 3], ['halfSize', motion.halves, 3], ['glow', motion.glow, 1]]
            .map(([name, array, width]) => {
                const attribute = new THREE.InstancedBufferAttribute(array, width);
                attribute.setUsage(THREE.DynamicDrawUsage);
                geometry.setAttribute(name, attribute);
                return attribute;
            });
        const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
            vertexShader: grooveVertex, fragmentShader: grooveFragment, uniforms: this.uniforms,
            defines: { EXTENT: groove.size.toFixed(1) },
        }));
        mesh.frustumCulled = false;     // the instances are not in its bounds
        this.scene.add(mesh);
    }

    onResize(width, height, pixelRatio) {
        const { camera } = this;
        camera.fov = groove.fov;
        camera.near = 1;
        camera.far = 200;
        camera.updateProjectionMatrix();
        // Fit the lattice and its reaching bars in the narrower direction.
        const across = Math.tan(THREE.MathUtils.degToRad(groove.fov/2))*Math.min(1, camera.aspect);
        this.distance = groove.radius/Math.sin(Math.atan(across));
        this.uniforms.uDepth.value.set(this.distance - .6*groove.radius, this.distance + groove.radius);
        // Half of an edge's width: the two faces that meet there ink a half each.
        this.uniforms.uPen.value = Math.max(1, groove.pen*Math.min(width, height)*pixelRatio);
    }

    onUpdate(audio, beats, dt) {
        const { motion, camera } = this;
        motion.advance(audio, beats, dt);
        for (const attribute of this.moving) attribute.needsUpdate = true;
        const yaw = Math.PI/4 + motion.yaw, pitch = groove.pitch + motion.nod;
        const distance = this.distance*(1 - groove.punch*motion.punch);
        camera.position.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch))
            .multiplyScalar(distance);
        camera.lookAt(0, 0, 0);
    }
}

const rectGrooveDefinition = {
    id: 'rect-groove', name: 'Rect Groove', variants: groove.variants,
    create: context => new RectGrooveScene(context),
};

export { rectGrooveDefinition };
