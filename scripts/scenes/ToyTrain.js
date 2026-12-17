/*
    ToyTrain.js - a toy steam train circling the tree. At cruising speed the
    drivers turn once per beat, bass hits shove it forward, and the vocal
    range sets how often its chimney puffs.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHRISTMAS } from '../config.js';
import { PartKit } from './ChristmasParts.js';
import { shadowVertex, shadowFragment, puffVertex, puffFragment } from '../shaders/Christmas.js';

const { PI } = Math;
const settings = CHRISTMAS.train;
const RAIL_TOP = .05;
const GAUGE = .076;
const ease = (dt, seconds) => 1-Math.exp(-dt/seconds);
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

// The oval the train runs on, around the tree, in floor coordinates (x, z).
export function trackCurve(tree = CHRISTMAS.tree, [a, b] = settings.radii) {
    const curve = new THREE.EllipseCurve(tree.x, tree.z, a, b, 0, 2*PI, false, 0);
    curve.arcLengthDivisions = 600;
    return curve;
}

// Where a floor point lies relative to the track: below 1 inside the oval,
// above 1 outside it.
export function trackRadius(x, z, tree = CHRISTMAS.tree, [a, b] = settings.radii) {
    return Math.hypot((x-tree.x)/a, (z-tree.z)/b);
}

export class TrainRun {
    constructor(length) {
        this.length = length;
        this.distance = 0;
        this.speed = settings.idleSpeed;
        this.presence = 0;
        this.bassFloor = 0;
        this.steamDue = 0;
    }

    // bpm is 0 until the analyzer finds a tempo; the levels are 0..1.
    // Returns how many puffs of steam to release this frame.
    update({ bpm = 0, loudness = 0, bass = 0, vocal = 0 }, dt) {
        this.presence += (smooth(.04, .42, loudness)-this.presence)*ease(dt, settings.presenceSeconds);
        this.bassFloor += (bass-this.bassFloor)*ease(dt, settings.bassFloorSeconds);
        const tempo = bpm > 0 ? bpm : settings.fallbackBpm;
        const cruise = 2*PI*settings.wheelRadius*tempo/60;
        const surge = settings.surge*Math.max(0, bass-this.bassFloor);
        const target = settings.idleSpeed+(cruise-settings.idleSpeed)*this.presence+surge;
        this.speed += (target-this.speed)*ease(dt, settings.speedSeconds);
        this.distance = (this.distance+this.speed*dt)%this.length;
        const rate = settings.idlePuffsPerSecond+
            (settings.puffsPerSecond-settings.idlePuffsPerSecond)*smooth(.03, .55, vocal);
        this.steamDue += rate*dt;
        const puffs = Math.floor(this.steamDue);
        this.steamDue -= puffs;
        return puffs;
    }
}

const red = 0xb0141f, black = 0x1b1617, gold = 0xe7b75a, green = 0x1d5b38, cream = 0xf3e2c0;

// Unit primitives, scaled per part.
const cube = new THREE.BoxGeometry();
const rod = new THREE.CylinderGeometry(.5, .5, 1, 18).rotateZ(PI/2);    // along x
const axle = new THREE.CylinderGeometry(.5, .5, 1, 16).rotateX(PI/2);   // along z
const upright = new THREE.CylinderGeometry(.5, .5, 1, 18);
const ball = new THREE.SphereGeometry(.5, 16, 10);

// A spoked toy wheel of radius 1 facing +z, flange on the -z (inner) side.
function wheelGeometry() {
    const kit = new PartKit();
    const disc = (color, r, width, z = 0) => kit.add('wheel', axle, color, 0, 0, z, 2*r, 2*r, width);
    disc(0x262021, 1, .5);
    disc(0x2f2828, 1.14, .18, -.25);
    disc(red, .84, .6);
    disc(gold, .2, .8);
    // A counterweight and a crank pin show the wheel turning.
    kit.add('wheel', axle, 0x6f0a10, -.44, 0, .05, .66, .5, .62);
    kit.add('wheel', axle, gold, .5, 0, .35, .18, .18, .4);
    return kit.merged('wheel');
}

export function makeTrain(scene, { reflection, timber }) {
    const curve = trackCurve();
    const length = curve.getLength();
    const group = new THREE.Group();
    scene.add(group);
    const place = new THREE.Object3D();
    const point = new THREE.Vector2(), tangent = new THREE.Vector2();

    // ---- track ----
    const ties = Math.round(length/.058);
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ map: timber }), ties);
    for (let i = 0; i < ties; i++) {
        curve.getPointAt(i/ties, point);
        curve.getTangentAt(i/ties, tangent);
        place.position.set(point.x, .034, point.y);
        place.rotation.set(0, Math.atan2(-tangent.y, tangent.x), 0);
        place.scale.set(.024, .012, .13);
        place.updateMatrix();
        sleepers.setMatrixAt(i, place.matrix);
        sleepers.setColorAt(i, new THREE.Color().setHSL(.06, .4, .3+.05*((i*7)%5)/5));
    }
    group.add(sleepers);
    const steel = new THREE.MeshPhongMaterial({
        color: 0xc9c2b6, envMap: reflection, combine: THREE.MixOperation, reflectivity: .35,
        shininess: 90, specular: 0xffffff,
    });
    // Both rails in one draw.
    const rails = [-1, 1].map(side => {
        const points = [];
        for (let i = 0; i < 240; i++) {
            curve.getPointAt(i/240, point);
            curve.getTangentAt(i/240, tangent);
            points.push(new THREE.Vector3(point.x-tangent.y*side*GAUGE/2, RAIL_TOP-.005,
                point.y+tangent.x*side*GAUGE/2));
        }
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 300, .0055, 5, true);
    });
    group.add(new THREE.Mesh(mergeGeometries(rails), steel));
    rails.forEach(rail => rail.dispose());

    // ---- rolling stock ----
    const paint = new THREE.MeshPhongMaterial({
        vertexColors: true, shininess: 70, specular: 0x5a4a40, envMap: reflection,
        combine: THREE.AddOperation, reflectivity: .06,
    });
    const metal = new THREE.MeshPhongMaterial({
        vertexColors: true, shininess: 110, specular: 0xffe2a0, envMap: reflection,
        combine: THREE.AddOperation, reflectivity: .28,
    });
    const matte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const wheels = [];     // [car index, x, radius, side]
    const cars = [];
    const lamps = [];

    function car(carLength, axles, chassisWidth, build) {
        const kit = new PartKit();
        const body = new THREE.Group();
        body.matrixAutoUpdate = false;
        const box = (material, color, x, y, z, w, h, d, ry = 0) =>
            kit.add(material, cube, color, x, y, z, w, h, d, 0, ry);
        const parts = {
            box,
            rod: (material, color, x, y, z, r, len) => kit.add(material, rod, color, x, y, z, len, 2*r, 2*r),
            post: (material, color, x, y, z, r, len) => kit.add(material, upright, color, x, y, z, 2*r, len, 2*r),
            ball: (material, color, x, y, z, w, h = w, d = w) => kit.add(material, ball, color, x, y, z, w, h, d),
            kit,
        };
        build(parts);
        box(paint, black, 0, .118, 0, carLength-.03, .014, chassisWidth);
        for (const end of [-1, 1]) box(metal, 0x3b3536, end*(carLength/2-.008), .114, 0, .03, .012, .02);
        kit.build(body);
        for (const [x, radius] of axles) for (const side of [-1, 1]) wheels.push([cars.length, x, radius, side]);
        cars.push({ body, length: carLength });
        group.add(body);
        return body;
    }

    // Locomotive: red boiler with brass bands, black smokebox and chimney.
    const drivers = [.085, -.005, -.095];
    const loco = car(.46, [...drivers.map(x => [x, settings.wheelRadius]), [.178, .024]], .05,
        ({ box, rod, post, ball, kit }) => {
            box(paint, black, .015, .142, 0, .4, .012, .15);
            box(paint, red, .015, .134, 0, .4, .01, .154);
            rod(paint, red, .045, .2, 0, .05, .22);
            for (const x of [-.04, .035, .11]) rod(metal, gold, x, .2, 0, .0515, .007);
            rod(paint, black, .18, .2, 0, .052, .055);
            rod(paint, 0x2b2526, .209, .2, 0, .041, .006);
            ball(metal, gold, .214, .2, 0, .014);
            post(paint, black, .18, .283, 0, .019, .07);
            kit.add(paint, new THREE.CylinderGeometry(.5, .36, 1, 18), black, .18, .324, 0, .058, .018, .058);
            kit.add(metal, new THREE.TorusGeometry(.5, .12, 6, 18).rotateX(PI/2), gold, .18, .333, 0, .056, .05, .056);
            ball(metal, gold, .08, .25, 0, .05, .048, .05);
            ball(metal, gold, 0, .247, 0, .036, .034, .036);
            post(metal, gold, -.055, .262, 0, .005, .03);
            rod(paint, black, .195, .263, 0, .015, .026);
            rod(lit, 0xfff2c4, .209, .263, 0, .011, .004);
            for (const side of [-1, 1]) {
                rod(metal, gold, .045, .222, side*.052, .003, .2);
                rod(paint, black, .155, .091, side*.072, .021, .055);
                for (const x of [.128, .182]) rod(metal, gold, x, .091, side*.072, .0215, .006);
                // Splashers over the drivers.
                for (const x of drivers) {
                    kit.add(paint, new THREE.CylinderGeometry(.5, .5, 1, 16, 1, false, -PI/2, PI).rotateX(PI/2),
                        red, x, .14, side*.05, .092, .092, .02);
                }
            }
            // Cab with glowing windows and an arched roof.
            box(paint, red, -.13, .23, 0, .12, .165, .142);
            box(paint, black, -.13, .319, 0, .145, .012, .168);
            box(paint, black, -.13, .328, 0, .14, .008, .12);
            box(metal, gold, -.13, .309, 0, .124, .006, .146);
            for (const side of [-1, 1]) {
                box(lit, 0x8a5628, -.13, .265, side*.0715, .058, .05, .002);
                box(lit, 0x8a5628, -.0695, .278, side*.036, .002, .032, .03);
            }
            // Pilot (cowcatcher) and buffer beam.
            const pilot = new THREE.Shape([
                new THREE.Vector2(0, .13), new THREE.Vector2(0, .062), new THREE.Vector2(.05, .062),
            ]);
            kit.add(paint, new THREE.ExtrudeGeometry(pilot, { depth: .12, bevelEnabled: false }).translate(0, 0, -.06),
                red, .215, 0, 0);
            box(paint, red, .218, .138, 0, .012, .026, .154);
            for (const side of [-1, 1]) rod(metal, gold, .23, .138, side*.05, .009, .018);
        });
    lamps.push({ local: new THREE.Vector3(.216, .263, 0), color: 0xffe9b8, size: .16, body: loco });
    const stack = new THREE.Vector3(.18, .345, 0);

    car(.22, [[.06, .028], [-.06, .028]], .13, ({ box, ball }) => {
        box(paint, red, 0, .177, 0, .2, .104, .136);
        box(metal, gold, 0, .218, 0, .204, .006, .14);
        box(paint, black, 0, .128, 0, .204, .008, .14);
        ball(matte, 0x1c1918, 0, .23, 0, .17, .05, .11);
        for (let i = 0; i < 9; i++) {
            ball(matte, 0x2b2524, -.07+i*.018, .248+.006*Math.sin(i*2.3), .025*Math.sin(i*4.1), .03);
        }
    });

    // Open wagon with presents.
    car(.26, [[.075, .028], [-.075, .028]], .13, ({ box }) => {
        box(paint, 0x5a3420, 0, .13, 0, .24, .01, .13);
        for (const side of [-1, 1]) {
            box(paint, green, 0, .168, side*.063, .24, .07, .006);
            box(paint, green, side*.117, .168, 0, .006, .07, .13);
            box(metal, gold, 0, .205, side*.063, .244, .006, .01);
        }
        [[-.065, red, gold, .07], [.03, cream, red, .085], [.085, gold, green, .05]].forEach(([x, wrap, trim, s]) => {
            const yaw = x*9;
            box(paint, wrap, x, .136+s/2, 0, s, s, s, yaw);
            box(paint, trim, x, .136+s/2, 0, s+.003, s+.003, .012, yaw);
            box(paint, trim, x, .136+s/2, 0, .012, s+.003, s+.003, yaw);
        });
    });

    // Flat wagon carrying a little decorated fir.
    car(.26, [[.075, .028], [-.075, .028]], .13, ({ box, ball, kit }) => {
        box(paint, 0x6b3a1f, 0, .132, 0, .24, .014, .14);
        for (const x of [-.1, 0, .1]) for (const side of [-1, 1]) box(paint, 0x4a2814, x, .152, side*.066, .008, .03, .008);
        const deck = .139, base = deck+.03;
        box(paint, red, 0, deck+.015, 0, .05, .03, .05);
        const cone = new THREE.ConeGeometry(.5, 1, 14);
        // Heights measured from the top of the stand, including the baubles.
        [[.18, .12, .06], [.14, .1, .12], [.1, .085, .175]].forEach(([w, h, y]) =>
            kit.add(matte, cone, 0x1f5a2e, 0, base+y, 0, w, h, w));
        [[.05, .04, .03, red], [-.04, .098, -.03, gold], [.02, .15, .035, cream], [-.03, .086, .05, gold]]
            .forEach(([x, y, z, c]) => ball(metal, c, x, base+y, z, .018));
        ball(metal, gold, 0, base+.22, 0, .024);
    });

    // Caboose with a cupola and a red tail lamp.
    const caboose = car(.26, [[.075, .028], [-.075, .028]], .13, ({ box, post }) => {
        box(paint, red, 0, .195, 0, .2, .13, .13);
        box(paint, black, 0, .265, 0, .22, .012, .15);
        box(paint, red, 0, .29, 0, .08, .04, .1);
        box(paint, black, 0, .314, 0, .1, .01, .12);
        for (const side of [-1, 1]) {
            for (const x of [-.05, .05]) box(lit, 0x8a5426, x, .21, side*.066, .04, .04, .002);
            box(lit, 0x8a5426, 0, .29, side*.051, .05, .02, .002);
            for (const z of [-.05, 0, .05]) post(metal, gold, side*.115, .15, z, .003, .05);
            box(metal, gold, side*.115, .175, 0, .004, .004, .11);
        }
    });
    lamps.push({ local: new THREE.Vector3(-.132, .22, 0), color: 0xff3018, size: .09, body: caboose });

    const wheelMesh = new THREE.InstancedMesh(wheelGeometry(), new THREE.MeshPhongMaterial({
        vertexColors: true, shininess: 60, specular: 0x6a5a4a,
    }), wheels.length);
    group.add(wheelMesh);
    const rods = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial({
        color: 0xd8d0c4, shininess: 90, specular: 0xffffff,
    }), 2);
    group.add(rods);
    const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        vertexShader: shadowVertex, fragmentShader: shadowFragment, transparent: true, depthWrite: false,
    }), cars.length);
    group.add(shadows);

    // ---- steam ----
    const puffCount = 40;
    const puffs = Array.from({ length: puffCount }, () => ({
        age: 1, life: 1, grow: 1, position: new THREE.Vector3(), velocity: new THREE.Vector3(), seed: Math.random(),
    }));
    const cloudGeometry = new THREE.BufferGeometry();
    for (const [name, width] of [['position', 3], ['size', 1], ['alpha', 1], ['seed', 1]]) {
        cloudGeometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(puffCount*width), width)
            .setUsage(THREE.DynamicDrawUsage));
    }
    const height = { value: 720 };
    const cloud = new THREE.Points(cloudGeometry, new THREE.ShaderMaterial({
        uniforms: { height }, vertexShader: puffVertex, fragmentShader: puffFragment,
        transparent: true, depthWrite: false,
    }));
    cloud.frustumCulled = false;
    group.add(cloud);

    // ---- motion ----
    const consist = [];
    let offset = 0;
    for (const { length: l } of cars) {
        consist.push(offset+l/2);
        offset += l+.012;
    }
    const run = new TrainRun(length);
    run.distance = length*.3;
    const front = new THREE.Vector2(), back = new THREE.Vector2();
    const matrix = new THREE.Matrix4(), spin = new THREE.Matrix4(), flip = new THREE.Matrix4().makeRotationY(PI);
    const wheelScale = new THREE.Vector3();
    const chimney = new THREE.Vector3(), previous = new THREE.Vector3(), velocity = new THREE.Vector3();
    const along = d => (d%length+length)%length/length;
    let started = false;

    function update(levels, dt, rendererHeight) {
        let release = run.update(levels, dt);
        cars.forEach(({ body, length: l }, i) => {
            const center = run.distance-consist[i];
            curve.getPointAt(along(center+l*.32), front);
            curve.getPointAt(along(center-l*.32), back);
            body.position.set((front.x+back.x)/2, 0, (front.y+back.y)/2);
            body.rotation.y = Math.atan2(-(front.y-back.y), front.x-back.x);
            body.updateMatrix();
            place.position.set(body.position.x, .046, body.position.z);
            place.rotation.set(-PI/2, body.rotation.y, 0, 'YXZ');
            place.scale.set(l*1.3, .32, 1);
            place.updateMatrix();
            shadows.setMatrixAt(i, place.matrix);
        });
        shadows.instanceMatrix.needsUpdate = true;
        wheels.forEach(([index, x, radius, side], i) => {
            // The left wheels face outward too, so they turn the other way locally.
            const angle = -run.distance/radius;
            spin.makeRotationZ(side > 0 ? angle : -angle);
            if (side < 0) spin.premultiply(flip);
            spin.scale(wheelScale.set(radius, radius, .022));
            spin.setPosition(x, RAIL_TOP+radius, side*(GAUGE/2+.005));
            wheelMesh.setMatrixAt(i, matrix.multiplyMatrices(cars[index].body.matrix, spin));
        });
        wheelMesh.instanceMatrix.needsUpdate = true;
        // Side rods ride the crank pins of the coupled drivers, half a turn
        // apart on the two sides.
        const crank = -run.distance/settings.wheelRadius;
        const pin = .5*settings.wheelRadius;
        for (let i = 0; i < 2; i++) {
            const s = i ? 1 : -1;
            place.position.set(-.005+s*pin*Math.cos(crank), RAIL_TOP+settings.wheelRadius+s*pin*Math.sin(crank),
                s*(GAUGE/2+.017));
            place.rotation.set(0, 0, 0);
            place.scale.set(.2, .008, .004);
            place.updateMatrix();
            rods.setMatrixAt(i, matrix.multiplyMatrices(loco.matrix, place.matrix));
        }
        rods.instanceMatrix.needsUpdate = true;

        chimney.copy(stack).applyMatrix4(loco.matrix);
        if (started && dt > 0) velocity.subVectors(chimney, previous).divideScalar(dt);
        started = true;
        previous.copy(chimney);
        const attributes = cloudGeometry.attributes;
        puffs.forEach((puff, i) => {
            if (puff.age >= 1 && release > 0) {
                release--;
                puff.age = 0;
                puff.life = settings.puffSeconds*(.75+.5*Math.random());
                puff.position.copy(chimney);
                puff.velocity.set(velocity.x*.5+(Math.random()-.5)*.06, .2+.12*Math.random(),
                    velocity.z*.5+(Math.random()-.5)*.06);
                puff.grow = .7+.6*Math.random();
            }
            if (puff.age < 1) {
                puff.age = Math.min(1, puff.age+dt/puff.life);
                const drag = Math.exp(-2.4*dt);
                puff.velocity.x *= drag;
                puff.velocity.z *= drag;
                puff.velocity.y = .07+(puff.velocity.y-.07)*Math.exp(-1.1*dt);
                puff.position.addScaledVector(puff.velocity, dt);
            }
            const f = puff.age;
            attributes.position.setXYZ(i, puff.position.x, puff.position.y, puff.position.z);
            attributes.size.setX(i, f < 1 ? (.05+.26*Math.sqrt(f))*puff.grow : 0);
            attributes.alpha.setX(i, f < 1 ? .85*smooth(0, .06, f)*(1-f)**1.3 : 0);
            attributes.seed.setX(i, puff.seed);
        });
        for (const name of ['position', 'size', 'alpha', 'seed']) attributes[name].needsUpdate = true;
        height.value = rendererHeight;
        for (const lamp of lamps) lamp.position.copy(lamp.local).applyMatrix4(lamp.body.matrix);
    }
    lamps.forEach(lamp => lamp.position = new THREE.Vector3());
    update({}, 0, 720);
    return { update, lamps, run, puffs, caboose };
}
