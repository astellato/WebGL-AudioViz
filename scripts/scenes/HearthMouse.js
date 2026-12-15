/*
    HearthMouse.js - a shy guest that only crosses the rug on a musical accent.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { CHRISTMAS } from '../config.js';
import { shadowVertex, shadowFragment } from '../shaders/Christmas.js';

const settings = CHRISTMAS.mouse;
const { sin, cos, PI } = Math;
// Along the front of the hearth, clear of the table legs and the presents.
const spots = [[-2.32,2.38], [1.46,2.74], [-.65,1.96], [1.32,2.14], [-1.57,2.61]];
// Where it hides between outings, each with the route there from the rug:
// off stage to the left or the right, or round the right of the tree to the
// floor behind it, clear of the presents.
export const hides = [
    [[-9.5,2.5]],
    [[10,2.6]],
    [[6,2.35], [5.95,.42], [4.4,.3]],
];

export class MouseRun {
    constructor(random = Math.random) {
        this.random = random;
        this.hidden = true;
        this.rest = settings.firstRest;
        this.hide = hides[Math.floor(random()*hides.length)];
        [this.x,this.z] = this.hide[this.hide.length-1];
        this.spot = Math.floor(random()*spots.length);
        this.progress = 1;
        this.yaw = PI;
        this.stride = 0;
        this.lift = 0;
        this.time = 0;
        this.legs = [];
    }

    // The legs of the next run: out of hiding to a spot, on to the next spot,
    // or away to a hiding place.
    plan() {
        if (this.hidden) {
            const [low,high] = settings.visits;
            this.visits = low+Math.floor(this.random()*(high-low+1));
            const back = this.hide.slice(0,-1).reverse().map(point => [point,0]);
            return [...back, [spots[this.spot],.24]];
        }
        if (this.visits <= 0) {
            this.hide = hides[Math.floor(this.random()*hides.length)];
            return this.hide.map((point,i) => [point,i ? 0 : .12]);
        }
        this.spot = (this.spot+1)%spots.length;
        return [[spots[this.spot],.24]];
    }

    // A point the camera should see before the mouse sets off: the spot it is
    // coming out to, the middle of its next dash, or where it starts for home.
    peek() {
        if (this.hidden) return spots[this.spot];
        if (this.visits <= 0) return [this.x,this.z];
        const [x,z] = spots[(this.spot+1)%spots.length];
        return [(this.x+x)/2,(this.z+z)/2];
    }

    update(beat, loudness, dt, inView = true) {
        this.time += dt;
        if (this.progress === 1) {
            this.rest -= dt;
            const accent = beat?.onBeat && beat.strength >= settings.strength && loudness >= settings.loudness;
            if (!inView || this.rest > 0 || !accent) return;
            this.legs = this.plan();
            this.hidden = false;
            this.startLeg();
        }
        const [endX,endZ] = this.to;
        const [x,z] = this.from;
        const dx = endX-x, dz = endZ-z;
        const distance = Math.hypot(dx,dz);
        this.elapsed += dt;
        this.progress = Math.min(1,this.elapsed*settings.speed/distance);
        const p = this.progress;
        // A leg that runs on into another keeps its pace through the join.
        const more = this.legs.length > 0;
        const t = this.first ? (more ? p*p*(1.5-.5*p) : p*p*(3-2*p)) : more ? p : p*(2-p);
        // Pivot toward the route as the hind legs push off. Keep the angle
        // continuous when the tangent crosses the negative X axis.
        const along = Math.atan2(dz,dx), arc = this.arc;
        const slope = arc*PI*cos(t*PI)/Math.max(distance,1e-6);
        const heading = -(along+Math.atan(slope));
        const turn = THREE.MathUtils.smoothstep(this.elapsed,0,settings.turnSeconds);
        let target = heading;
        while (target-this.startYaw > PI) target -= 2*PI;
        while (target-this.startYaw < -PI) target += 2*PI;
        this.yaw = this.startYaw+(target-this.startYaw)*turn;
        // Sideways bow of the route, perpendicular to it.
        const bow = arc*sin(t*PI);
        this.x = x+dx*t-dz/Math.max(distance,1e-6)*bow;
        this.z = z+dz*t+dx/Math.max(distance,1e-6)*bow;
        const phase = 2*PI*t*distance/settings.boundLength;
        const drive = Math.min(1,this.first ? 5*p : 1,this.legs.length ? 1 : 5*(1-p));
        this.stride = drive*sin(phase);
        this.lift = drive*(.5-.5*cos(phase));
        if (p === 1) {
            if (this.legs.length) {
                this.startLeg(false);
                return;
            }
            this.stride = this.lift = 0;
            if (this.to === this.hide[this.hide.length-1] && this.visits <= 0) {
                this.hidden = true;
                const [low,high] = settings.hideSeconds;
                this.rest = low+this.random()*(high-low);
                this.spot = Math.floor(this.random()*spots.length);
            } else {
                this.visits--;
                this.rest = settings.restSeconds;
            }
        }
    }

    startLeg(first = true) {
        const [to,arc] = this.legs.shift();
        this.from = [this.x,this.z];
        this.to = to;
        this.arc = arc;
        this.first = first;
        this.progress = 0;
        this.elapsed = 0;
        this.startYaw = this.yaw;
    }
}

// Narrow the snout and shoulders, with a warm pale underside that wraps
// around the cheeks. The texture's long fibers run from nose to rump.
function pelt(material, face) {
    const geometry = new THREE.SphereGeometry(1,36,24).rotateZ(-PI/2);
    const { position } = geometry.attributes;
    const colors = [];
    const brown = new THREE.Color(0xbea493), cream = new THREE.Color(0xffedcd);
    for (let i=0; i<position.count; i++) {
        const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
        const radius = face ? .075*(1-.46*x) : .093*(1-.23*x);
        const height = face ? -.032*x : -.013*x;
        position.setXYZ(i,x*(face ? .102 : .159),height+y*radius,z*radius*.91);
        const bib = THREE.MathUtils.smoothstep(-y+(face ? .55*x : 0),.08,.54);
        const color = brown.clone().lerp(cream,bib);
        colors.push(color.r,color.g,color.b);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry,material);
}

export function makeMouse(scene,fur) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const head = new THREE.Group();
    root.scale.setScalar(1.13);
    root.add(body);
    scene.add(root);
    const coat = new THREE.MeshPhongMaterial({
        map: fur, bumpMap: fur, bumpScale: .004, vertexColors: true, specular: 0x191211,
    });
    const torso = pelt(coat,false);
    torso.position.set(-.03,.105,0);
    body.add(torso,head);
    head.position.set(.103,.126,0);
    head.add(pelt(coat,true));
    const pink = 0xe69d91;
    const geometry = new THREE.SphereGeometry(.5,16,10);
    const material = new THREE.MeshLambertMaterial();
    const pose = new THREE.Object3D();
    const details = new THREE.InstancedMesh(geometry,material,9);
    let index = 0;
    function detail(color,x,y,z,w,h,d) {
        pose.position.set(x,y,z);
        pose.scale.set(w,h,d);
        pose.updateMatrix();
        details.setMatrixAt(index,pose.matrix);
        details.setColorAt(index++,new THREE.Color(color));
    }
    detail(0xb96560,.102,-.028,0,.028,.024,.031);
    const hairs = [], shades = [];
    for (const side of [-1,1]) {
        detail(0x160f0c,.036,.014,side*.049,.035,.037,.026);
        detail(0xffffff,.043,.022,side*.059,.009,.009,.009);
        // Fine whiskers fanning from the muzzle, curving back and fading to nothing.
        for (const i of [-1,-.35,.3,1]) {
            const root = new THREE.Vector3(.079-.004*i,-.027+.004*i,side*.024);
            const bend = new THREE.Vector3(.056,-.024+i*.013,side*.079);
            const tip = new THREE.Vector3(.02+i*.014,-.03+i*.022,side*.115);
            const curve = new THREE.QuadraticBezierCurve3(root,bend,tip);
            for (let k=0; k<8; k++) {
                for (const t of [k/8,(k+1)/8]) {
                    hairs.push(...curve.getPoint(t).toArray());
                    shades.push(.44,.39,.34,.62*(1-t)**1.3);
                }
            }
        }
    }
    // The last four instances form the moving ears and their pink linings.
    const earStart = index;
    for (let i=0; i<4; i++) details.setColorAt(earStart+i,new THREE.Color(i%2 ? pink : 0x947565));
    const whiskers = new THREE.BufferGeometry();
    whiskers.setAttribute('position',new THREE.Float32BufferAttribute(hairs,3));
    whiskers.setAttribute('color',new THREE.Float32BufferAttribute(shades,4));
    head.add(details,new THREE.LineSegments(whiskers,new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, depthWrite: false,
    })));
    const tailPath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(), new THREE.Vector3(-.085,-.069,.017),
        new THREE.Vector3(-.17,-.082,.068), new THREE.Vector3(-.285,-.083,.022),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailPath,24,.009,8),
        new THREE.MeshLambertMaterial({ color: 0xbb8273 }));
    tail.position.set(-.157,.096,0);
    const vertices = tail.geometry.attributes.position;
    const rest = vertices.clone();
    const center = new THREE.Vector3();
    for (let i=0; i<rest.count; i++) {
        const t = tail.geometry.attributes.uv.getX(i);
        tailPath.getPointAt(t,center);
        rest.setXYZ(i,...new THREE.Vector3().fromBufferAttribute(rest,i).lerp(center,.72*t).toArray());
    }
    root.add(tail);
    const paws = new THREE.InstancedMesh(geometry,material,8);
    for (let i=0; i<4; i++) {
        paws.setColorAt(i,new THREE.Color(pink));
        paws.setColorAt(i+4,new THREE.Color(0x998173));
    }
    root.add(paws);
    const shadow = new THREE.InstancedMesh(new THREE.PlaneGeometry(.61,.32),new THREE.ShaderMaterial({
        vertexShader: shadowVertex, fragmentShader: shadowFragment, transparent: true, depthWrite: false,
    }),1);
    shadow.setMatrixAt(0,new THREE.Matrix4().makeRotationX(-Math.PI/2));
    root.add(shadow);
    const run = new MouseRun();
    const midpoint = new THREE.Vector3();
    return (beat,loudness,dt,camera) => {
        let inView = true;
        if (beat?.onBeat && run.progress === 1) {
            const [x,z] = run.peek();
            camera.updateMatrixWorld();
            midpoint.set(x,.12,z).project(camera);
            inView = Math.abs(midpoint.x)<.9 && Math.abs(midpoint.y)<.94 && midpoint.z<1;
        }
        run.update(beat,loudness,dt,inView);
        root.visible = !run.hidden;
        root.position.set(run.x,.029,run.z);
        root.rotation.y = run.yaw;
        const idle = run.progress === 1;
        const sniff = idle ? Math.max(0,sin(2*PI*run.time/settings.sniffSeconds))**6 : 0;
        const breath = idle ? .022*sin(5*run.time) : 0;
        torso.scale.y = 1+breath-.12*run.lift;
        torso.scale.x = 1+.14*run.lift;
        body.position.y = .039*run.lift;
        body.rotation.z = .105*run.stride+.12*sniff;
        head.rotation.z = .24*sniff+.069*sniff*sin(23*run.time)-.15*run.lift;
        head.rotation.y = -.42*sniff*cos(run.yaw);
        head.rotation.x = .096*sniff*sin(13*run.time);
        for (let i=0; i<2; i++) {
            const flick = sniff*Math.max(0,sin(17*run.time+i))**5;
            pose.rotation.z = .24+.48*flick+.43*run.lift;
            for (let layer=0; layer<2; layer++) {
                pose.position.set(-.039+.004*layer-.011*flick,.061+.003*layer-.009*run.lift,
                    (i ? 1 : -1)*(.059+.009*layer));
                pose.scale.set(.093-.016*layer,.113-.02*layer,.044-.011*layer);
                pose.updateMatrix();
                details.setMatrixAt(earStart+2*i+layer,pose.matrix);
            }
        }
        details.instanceMatrix.needsUpdate = true;
        for (let i=0; i<vertices.count; i++) {
            const t = tail.geometry.attributes.uv.getX(i);
            const sway = .006*sin(2*run.time-3*t)+.06*run.stride*t;
            vertices.setXYZ(i,rest.getX(i),rest.getY(i)+body.position.y*(1-t),rest.getZ(i)+t*sway);
        }
        vertices.needsUpdate = true;
        for (let i=0; i<4; i++) {
            const step = (i<2 ? -1 : 1)*(.09*run.lift-.035*run.stride);
            const lift = .043*run.lift+.022*Math.max(0,run.stride*(i%2 ? 1 : -1));
            const hip = i<2 ? -.094 : .07;
            const height = .084+body.position.y+.01*run.stride*(i<2 ? -1 : 1)-lift;
            pose.position.set(hip+step,.014+lift,i%2 ? .049 : -.049);
            pose.rotation.z = 0;
            pose.scale.set(.068,.028,.033);
            pose.updateMatrix();
            paws.setMatrixAt(i,pose.matrix);
            pose.position.x -= step*.5+.011;
            pose.position.y += height*.5;
            pose.rotation.z = Math.atan2(step,height);
            pose.scale.set(i<2 ? .056 : .034,Math.hypot(step,height)+.014,.033);
            pose.updateMatrix();
            paws.setMatrixAt(i+4,pose.matrix);
        }
        paws.instanceMatrix.needsUpdate = true;
    };
}
