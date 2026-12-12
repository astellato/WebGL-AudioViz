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

export class MouseRun {
    constructor() {
        this.rest = settings.firstRest;
        this.spot = 0;
        this.progress = 1;
        [this.x,this.z] = spots[0];
        this.yaw = 0;
        this.stride = 0;
        this.lift = 0;
        this.time = 0;
    }

    update(beat, loudness, dt, inView = true) {
        this.time += dt;
        if (this.progress === 1) {
            this.rest -= dt;
            const accent = beat?.onBeat && beat.strength >= settings.strength && loudness >= settings.loudness;
            if (!inView || this.rest > 0 || !accent) return;
            this.spot = (this.spot+1)%spots.length;
            this.progress = 0;
            this.startYaw = this.yaw;
            this.elapsed = 0;
        }
        const [x,z] = spots[(this.spot+spots.length-1)%spots.length];
        const [endX,endZ] = spots[this.spot];
        const dx = endX-x, dz = endZ-z;
        const distance = Math.hypot(dx,dz);
        this.elapsed += dt;
        this.progress = Math.min(1,this.elapsed*settings.speed/distance);
        const p = this.progress;
        const t = p*p*(3-2*p);
        // Pivot toward the route as the hind legs push off. Keep the angle
        // continuous when the tangent crosses the negative X axis.
        const slope = dz+.24*PI*cos(t*PI);
        const heading = dx > 0 ? -Math.atan(slope/dx) : -PI-Math.atan(slope/dx);
        const turn = THREE.MathUtils.smoothstep(this.elapsed,0,settings.turnSeconds);
        this.yaw = this.startYaw+(heading-this.startYaw)*turn;
        this.x = x+dx*t;
        this.z = z+dz*t+.24*sin(t*PI);
        const phase = 2*PI*t*distance/settings.boundLength;
        const drive = Math.min(1,5*p,5*(1-p));
        this.stride = drive*sin(phase);
        this.lift = drive*(.5-.5*cos(phase));
        if (p === 1) {
            this.stride = 0;
            this.rest = settings.restSeconds;
        }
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
    const hairs = [];
    for (const side of [-1,1]) {
        detail(0x160f0c,.036,.014,side*.049,.035,.037,.026);
        detail(0xffffff,.043,.022,side*.059,.009,.009,.009);
        for (let i=-1; i<=1; i++) {
            hairs.push(.08,-.028,side*.023, .054,-.025+i*.014,side*.084,
                .054,-.025+i*.014,side*.084, .011+i*.017,-.032+i*.025,side*.127);
        }
    }
    // The last four instances form the moving ears and their pink linings.
    const earStart = index;
    for (let i=0; i<4; i++) details.setColorAt(earStart+i,new THREE.Color(i%2 ? pink : 0x947565));
    const whiskers = new THREE.BufferGeometry();
    whiskers.setAttribute('position',new THREE.Float32BufferAttribute(hairs,3));
    head.add(details,new THREE.LineSegments(whiskers,new THREE.LineBasicMaterial({
        color: 0xffe6c6, transparent: true, opacity: .46, depthWrite: false,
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
            const [x,z] = spots[(run.spot+1)%spots.length];
            camera.updateMatrixWorld();
            midpoint.set((run.x+x)/2,.12,(run.z+z)/2+.24).project(camera);
            inView = Math.abs(midpoint.x)<.9 && Math.abs(midpoint.y)<.94 && midpoint.z<1;
        }
        run.update(beat,loudness,dt,inView);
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
