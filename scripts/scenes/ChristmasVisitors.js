/*
    ChristmasVisitors.js - little painted toys and their cameos on the camera tour.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { CHRISTMAS } from '../config.js';
import { PartKit } from './ChristmasParts.js';

// Keep the painted details in a single draw per moving part.
function toy() {
    const kit = new PartKit();
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
    const ball = new THREE.SphereGeometry(.5, 12, 8);
    const cylinder = new THREE.CylinderGeometry(.5, .5, 1, 16);
    const add = (shape, ...args) => kit.add(paint, shape, ...args);
    return {
        add,
        oval: (...args) => add(ball, ...args),
        tube: (...args) => add(cylinder, ...args),
        curve(color, radius, ...points) {
            const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
            add(new THREE.TubeGeometry(path, 10, radius, 6), color, 0, 0, 0);
        },
        mesh: () => new THREE.Mesh(kit.merged(paint), paint),
    };
}

export function makeSnowman() {
    // Pivot inside the bottom snowball. The right branch has its own shoulder.
    const { add, oval, tube, mesh } = toy();
    const coal = 0x151112, red = 0xce1021, twig = 0x522b18;
    oval(0xf1f9ff, 0,.033,0, .046);
    oval(0xf1f9ff, 0,.068,0, .037);
    for (const side of [-1,1]) oval(coal, side*.006,.072,.0165, .005);
    for (let i = -2; i <= 2; i++) oval(coal, i*.003,.061+i*i*.0007,.017, .002);
    add(new THREE.ConeGeometry(.005,.023,8), 0xff7612, 0,.068,.025, 1,1,1, Math.PI/2);
    for (const h of [.027,.04]) oval(coal, 0,h,.022, .005);
    tube(red, 0,.052,0, .046,.011,.046);
    oval(red, .014,.04,.018, .009,.029,.007, 0,0,.26);
    tube(coal, 0,.084,0, .045,.004,.045);
    tube(coal, 0,.096,0, .029,.024,.029);
    tube(red, 0,.09,0, .03,.005,.03);
    tube(twig, -.032,.038,0, .003,.036,.003, 0,0,1.22);
    tube(twig, -.043,.046,0, .0025,.013,.0025, 0,0,.3);
    const body = mesh();
    const arm = toy();
    arm.tube(twig, .019,0,0, .003,.04,.003, 0,0,Math.PI/2);
    arm.tube(twig, .031,.005,0, .0025,.013,.0025, 0,0,.52);
    arm.oval(red, .04,0,0, .016,.012,.012);
    arm.oval(red, .037,.006,0, .007);
    const hand = arm.mesh();
    hand.position.set(.016,.033,0);
    body.add(hand);
    body.wave = phase => {
        const lift = Math.sin(Math.PI*phase)**2;
        body.rotation.z = .29*lift;
        body.rotation.y = -.48*lift;
        hand.rotation.z = .34+lift*(.74+.54*Math.sin(phase*Math.PI*8));
    };
    body.wave(0);
    return body;
}

// A seated rag doll. The origin is the seat; the boots hang over its edge.
function makeElf() {
    const { add, oval, tube, curve, mesh } = toy();
    const face = toy(), eyes = toy();
    const green = 0x93d92e, red = 0xed1831, skin = 0xffc28e, hair = 0x8c3917, ink = 0x231422;
    const cone = new THREE.ConeGeometry(.5,1,12);
    const block = new THREE.BoxGeometry();
    add(new THREE.CylinderGeometry(.087,.122,.257,16), green, 0,.135,0);
    tube(ink, 0,.077,0, .239,.044,.239);
    add(block, 0xffca49, 0,.077,.119, .072,.055,.012);
    add(block, ink, 0,.077,.127, .045,.032,.006);
    oval(red, 0,.26,0, .303,.073,.27);
    for (let i = 0; i < 8; i++) {
        const a = i*Math.PI/4;
        add(cone, red, .107*Math.sin(a),.228,.107*Math.cos(a), .104,.09,.078, Math.PI,a);
    }
    face.oval(hair, 0,.454,-.026, .355,.323,.31);
    face.oval(skin, 0,.427,.012, .36,.306,.32);
    face.oval(hair, -.036,.54,.116, .166,.062,.059, 0,0,-.12);
    face.oval(skin, 0,.4,.172, .043,.032,.03);
    face.curve(ink, .0035, [-.052,.376,.151],[0,.36,.158],[.052,.376,.151]);
    for (const s of [-1,1]) {
        const x = .063*s;
        face.add(cone, skin, .202*s,.434,0, .11,.158,.073, 0,0,-s*.98);
        face.oval(0xfb8e73, .203*s,.433,.023, .039,.086,.02, 0,0,-s*.98);
        face.oval(0xff9175, .103*s,.398,.14, .056,.026,.014, 0,s*.55);
        face.oval(0xffffff, x,.444,.157, .072,.071,.036);
        eyes.oval(0x24779f, x,.444,.173, .047,.052,.016);
        eyes.oval(ink, x,.443,.18, .032,.039,.012);
        eyes.oval(0xffffff, x-.007,.453,.186, .011);
        face.oval(hair, x,.49,.143, .054,.009,.013, 0,s*.34,-s*.12);
        oval(green, s*.151,.15,0, .072,.245,.076, 0,0,s*.55);
        oval(0xffffff, s*.207,.063,0, .096,.038,.091, 0,0,s*.55);
        oval(0xffffff, s*.222,.035,.01, .066,.087,.078);
        oval(green, x,.027,.121, .075,.075,.221);
        tube(green, x,-.042,.206, .065,.151,.065);
        for (const y of [-.02,-.078]) tube(red, x,y,.206, .068,.028,.068);
        oval(red, x,-.128,.237, .081,.059,.137);
        curve(red,.014, [x,-.134,.275],[x*1.35,-.127,.304],[x*1.45,-.097,.306]);
    }
    // Taper the cap along a hooked centreline.
    const cap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        [0,.571,0],[.022,.717,0],[.13,.822,0],[.233,.773,0],[.273,.679,0],
    ].map(p => new THREE.Vector3(...p))), 20, 1, 16);
    const { position, normal, uv } = cap.attributes;
    const point = new THREE.Vector3(), direction = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
        const radius = .167*(1-uv.getX(i))**1.45;
        point.fromBufferAttribute(position,i).addScaledVector(direction.fromBufferAttribute(normal,i),radius-1);
        position.setXYZ(i,point.x,point.y,point.z);
    }
    cap.computeVertexNormals();
    face.add(cap, green, 0,0,0);
    face.tube(red, 0,.58,0, .36,.067,.34);
    face.oval(0xffffff, .273,.679,0, .079);
    const elf = mesh(), head = face.mesh(), pupils = eyes.mesh();
    head.position.y = .3;
    head.geometry.translate(0,-head.position.y,0);
    pupils.geometry.translate(0,-head.position.y,0);
    head.add(pupils);
    elf.add(head);
    return { elf, head, pupils };
}

export function seatElf(scene, caboose, random = Math.random) {
    const { elf, head, pupils } = makeElf();
    elf.name = 'christmas-elf';
    elf.visible = false;
    scene.add(elf);
    // Shot numbers: get into place before the camera arrives and wait for
    // the subject's close-up to finish before looking for a chance to leave.
    const seats = [
        { parent: scene, at: [-4.016,.822,2.914], yaw: .28, enter: 2, focus: 6 },
        { parent: scene, at: [.44,2.377,1.39], yaw: -.16, enter: 5, focus: 8 },
        { parent: caboose, at: [0,.319,0], yaw: Math.PI, enter: 5, focus: 11.5 },
    ];
    elf.scale.setScalar(.41);
    // Include the cap and boots for every head turn, not just the torso.
    const silhouette = new THREE.Sphere(head.position, .65);
    const bounds = new THREE.Sphere(), direction = new THREE.Vector3();
    const { elfChance, gazeChance } = CHRISTMAS.surprises;
    let lastTour = -1, seat, tracking;
    return (frustum, camera, tour, shot) => {
        if (tour !== lastTour) {
            lastTour = tour;
            // A ride that carried over the cut must still end off camera.
            if (elf.visible) seat = null;
            else {
                seat = random() < elfChance ? seats[Math.floor(random()*seats.length)] : null;
                tracking = seat && random() < gazeChance;
            }
        }
        if (!elf.visible) {
            if (!seat || shot < seat.enter || shot >= seat.focus) return;
            if (elf.parent !== seat.parent) seat.parent.add(elf);
            elf.position.set(...seat.at);
            elf.rotation.y = seat.yaw;
            head.rotation.set(0,0,0,'YXZ');
            pupils.position.set(0,0,0);
        }
        elf.updateWorldMatrix(true,false);
        if (!frustum.intersectsSphere(bounds.copy(silhouette).applyMatrix4(elf.matrixWorld))) {
            if (!elf.visible) elf.visible = true;
            else if (!seat || shot >= seat.focus) {
                elf.visible = false;
                seat = null;
            }
        } else if (elf.visible && tracking) {
            // In doll space, including the rotation of the moving caboose.
            elf.worldToLocal(camera.getWorldPosition(direction)).sub(head.position);
            const front = THREE.MathUtils.smoothstep(direction.z/direction.length(),-.25,.35);
            const yaw = Math.atan2(direction.x,direction.z);
            const pitch = Math.atan2(direction.y-.144,Math.hypot(direction.x,direction.z));
            head.rotation.y = front*THREE.MathUtils.clamp(.72*yaw,-.83,.83);
            head.rotation.x = -front*THREE.MathUtils.clamp(.72*pitch,-.26,.36);
            head.worldToLocal(camera.getWorldPosition(direction));
            direction.y -= .144;
            direction.z -= .157;
            direction.normalize();
            const reach = .014*THREE.MathUtils.smoothstep(direction.z,0,.4);
            pupils.position.set(direction.x*reach, direction.y*reach, 0);
        }
    };
}

export function makeSurprises(room, shots) {
    const { sleigh, snowman } = room;
    const { sleighChance, waveChance, flightSeconds, waveSeconds } = CHRISTMAS.surprises;
    let lastTour = -1, fly, wave;
    return time => {
        const tour = Math.floor(time/CHRISTMAS.tourSeconds);
        if (tour !== lastTour) {
            lastTour = tour;
            fly = Math.random() < sleighChance;
            wave = Math.random() < waveChance;
        }
        const t = time%CHRISTMAS.tourSeconds;
        const flight = (t-shots.window)/flightSeconds+.5;
        sleigh.visible = fly && flight >= 0 && flight < 1;
        if (sleigh.visible) {
            sleigh.position.set(-8.32+7.7*flight, 4.51+.21*flight+.06*Math.sin(flight*2*Math.PI), -4.8);
        }
        const phase = (t-shots.globe)/waveSeconds+.5;
        if (wave && phase >= 0 && phase < 1) snowman.wave(phase);
        else if (snowman.rotation.z) snowman.wave(0);
    };
}
