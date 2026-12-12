/*
    ChristmasRoom.js - batch the room by geometry and surface finish.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { billboardVertex, moonFragment, shadowVertex, shadowFragment, steamFragment } from '../shaders/Christmas.js';

const red = 0xa00918, gold = 0xf4c879, cream = 0xffedc4;
const wood = 0x633222, dark = 0x321920;
const { sin, cos, PI } = Math;

// Sweep a soft oval between the instep and heel seams. The cuff rolls over
// the leg; the final rings turn diagonally into the toe. UVs follow the yarn.
function stockingGeometry(initial = '') {
    // left x/y, right x/y, half depth
    const rings = [
        [-.15,0,.15,0,.078], [-.183,.014,.181,.013,.105],
        [-.19,.062,.185,.058,.114], [-.18,.13,.18,.12,.112],
        [-.146,.146,.15,.135,.077], [-.154,.20,.153,.19,.085],
        [-.144,.263,.146,.25,.08], [-.132,.33,.15,.316,.088],
        [-.145,.386,.142,.37,.09], [-.136,.43,.144,.43,.087],
        [-.15,.473,.142,.484,.085], [-.166,.5,.15,.545,.099],
        [-.189,.519,.136,.604,.112], [-.224,.53,.092,.649,.116],
        [-.267,.54,.017,.683,.11], [-.312,.553,-.069,.714,.109],
        [-.352,.575,-.163,.747,.106], [-.39,.609,-.254,.766,.094],
        [-.404,.646,-.332,.757,.067], [-.4,.69,-.38,.727,.024],
        [-.395,.709,-.395,.709,0],
    ];
    const seam = i => new THREE.CatmullRomCurve3(rings.map(r => new THREE.Vector3(r[i],r[i+1],r[4])),
        false, 'catmullrom', .42);
    const left = seam(0), right = seam(2);
    const positions = [], uvs = [], indices = [];
    // Sample exactly the same stitches for the embroidered patch as for the
    // underlying cuff, so it follows the rolled edge even in profile.
    const rows = initial ? 11 : 80, cols = initial ? 8 : 56;
    const tile = 'ACMP'.indexOf(initial);
    for (let j = 0; j <= rows; j++) {
        const t = (initial ? j+2 : j)/80, l = left.getPoint(t), r = right.getPoint(t);
        for (let i = 0; i <= cols; i++) {
            const u = (initial ? i+24 : i)/56, a = 2*PI*(u-.5);
            const across = .5+.5*sin(a);
            const x = l.x+(r.x-l.x)*across;
            const y = l.y+(r.y-l.y)*across;
            const rib = t < .18 ? .048*cos(32*a) : 0;
            const folds = .075*sin(a*5+y*16)+.055*sin(48*y+4*a);
            positions.push(x, -y+.009*cos(a*3+t*12)*(1-t), l.z*cos(a)*(1+rib+folds));
            if (initial) uvs.push((tile+i/cols)/4,1-j/rows);
            else uvs.push(u,1-t);
            if (i < cols && j < rows) {
                const k = j*(cols+1)+i;
                indices.push(k,k+cols+1,k+1, k+1,k+cols+1,k+cols+2);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    if (initial) geometry.translate(0,0,.002);
    return geometry;
}

// Folded brass: the long north/south points, shorter diagonal rays and
// recessed valleys all meet at the same raised central boss.
function starGeometry() {
    const positions = [], colors = [];
    const rim = [];
    for (let i = 0; i < 16; i++) {
        const a = i*PI/8;
        const r = i%2 ? .086 : i%4 ? .224 : i%8 ? .315 : .366;
        rim.push([r*sin(a), r*cos(a), i%2 ? 0 : .021]);
    }
    for (let i = 0; i < rim.length; i++) {
        const a = rim[i], b = rim[(i+1)%rim.length];
        const shade = new THREE.Color(i%2 ? 0xffe6a1 : 0xb46a1e);
        positions.push(0,0,.134, ...b, ...a, 0,0,-.08, ...a, ...b);
        for (let j = 0; j < 6; j++) colors.push(shade.r,shade.g,shade.b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
}

export function buildRoom(scene, bulb, candle, texture) {
    let seed = 24;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const pose = new THREE.Object3D();
    function batch(geometry, material = new THREE.MeshPhongMaterial({ shininess: 28, specular: 0x251810 })) {
        const instances = [];
        batches.push(() => {
            const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
            instances.forEach(([matrix, color], i) => {
                mesh.setMatrixAt(i, matrix);
                mesh.setColorAt(i, new THREE.Color(color));
            });
            scene.add(mesh);
        });
        return (color, x, y, z, w, h = w, d = w, roll = 0, yaw = 0, pitch = 0) => {
            pose.position.set(x, y, z);
            pose.scale.set(w, h, d);
            pose.rotation.set(pitch, yaw, roll, 'YXZ');
            pose.updateMatrix();
            instances.push([pose.matrix.clone(), color]);
        };
    }
    const batches = [];
    const box = batch(new THREE.BoxGeometry());
    const oak = texture('oak');
    const knit = texture('knit');
    const tartan = texture('tartan');
    const reflection = texture('reflection');
    reflection.mapping = THREE.EquirectangularReflectionMapping;
    const polished = new THREE.MeshPhongMaterial({
        envMap: reflection, combine: THREE.AddOperation, reflectivity: .19,
        shininess: 112, specular: 0xffe6b5,
    });
    const wool = texture('herringbone');
    const cloth = new THREE.MeshPhongMaterial({ map: wool, bumpMap: knit, bumpScale: .015, specular: 0x080605 });
    const woodFinish = new THREE.MeshPhongMaterial({ map: oak, bumpMap: oak, bumpScale: .018 });
    const timber = batch(new THREE.BoxGeometry(), woodFinish);
    const turned = batch(new THREE.CylinderGeometry(.5,.5,1,36),woodFinish);
    const gift = batch(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial({ map: tartan }));
    const paper = batch(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ map: texture('paper') }));
    const satin = batch(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial({
        map: texture('velour'), shininess: 12, specular: 0x805224,
    }));
    const oval = batch(new THREE.SphereGeometry(.5, 20, 12), cloth);
    const bauble = batch(new THREE.SphereGeometry(.5, 18, 12), polished);
    const berry = batch(new THREE.SphereGeometry(.5, 8, 6), polished);
    const nap = texture('velvet');
    const upholstery = new THREE.MeshLambertMaterial({ map: nap });
    const seat = batch(new RoundedBoxGeometry(1,1,1,4,.24), upholstery);
    const arm = batch(new THREE.SphereGeometry(.5,24,16),upholstery);
    const studs = batch(new THREE.SphereGeometry(.5,8,6),polished);
    const cushion = batch(new RoundedBoxGeometry(1,1,1,4,.21), new THREE.MeshPhongMaterial({ map: tartan }));
    const ribbon = batch(new THREE.TorusGeometry(.38,.095,6,24), polished);
    const brass = batch(new THREE.CylinderGeometry(.5,.5,1,28), polished);
    const wax = batch(new THREE.CylinderGeometry(.37,.5,1,24),
        new THREE.MeshPhongMaterial({ emissive: 0x4c1a06, specular: 0x44291d }));
    const bark = texture('bark');
    const char = new THREE.MeshPhongMaterial({
        map: bark, bumpMap: bark, bumpScale: .08, emissive: 0xff4c05, emissiveMap: texture('embers'),
    });
    const log = batch(new THREE.CylinderGeometry(.47,.5,1,25),char);
    const spruce = texture('spruce');
    spruce.wrapS = spruce.wrapT = THREE.ClampToEdgeWrapping;
    const needle = batch(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial({
        map: spruce, alphaTest: .34, side: THREE.DoubleSide,
    }));
    const winter = batch(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: spruce, alphaTest: .35 }));
    const velvet = batch(new THREE.CylinderGeometry(.5,.46,1,24),
        new THREE.MeshPhongMaterial({ map: texture('brocade'), specular: 0x432822 }));
    const cone = batch(new THREE.ConeGeometry(.5, 1, 9));
    const tube = batch(new THREE.CylinderGeometry(.5, .5, 1, 16));
    const shine = batch(new THREE.SphereGeometry(.5, 10, 8), new THREE.MeshBasicMaterial());
    const shade = batch(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
        vertexShader: shadowVertex, fragmentShader: shadowFragment, transparent: true, depthWrite: false,
    }));
    const steam = { age: { value: 0 }, warmth: { value: 0 } };
    function shadow(x, z, w, d) {
        shade(0, x, .052, z, w, d, 1, 0, 0, -PI/2);
    }

    function bow(x, y, z, s) {
        for (const side of [-1, 1]) {
            ribbon(red, x + side*s*.23, y, z, s*.58, s*.29, s*.6, side*.33, side*.31);
            box(red, x + side*s*.18, y-s*.29, z, s*.18, s*.58, .04, side*.42);
        }
        oval(0xe83229, x, y, z+.04, s*.28);
    }

    function greenery(x, y, z, i) {
        for (let j = 0; j < 8; j++) {
            needle(j%2 ? 0xabc68d : 0x527852, x+rand()*.17-.08, y+rand()*.16-.08,
                z+rand()*.14, .33, .38, 1, rand()*6, rand()-.5, rand()-.5);
        }
        bulb(x+rand()*.09, y+rand()*.25-.12, z+.19);
        if (i%2 === 0) bauble(i%4 ? red : gold, x, y-.07, z+.15, .065+rand()*.064);
        if (i%5 === 0) {
            for (let j = 0; j < 6; j++) berry(red, x+rand()*.13, y+rand()*.09, z+.19, .045);
        }
    }

    function ceilingGarland() {
        for (let span = -2; span <= 2; span++) {
            for (let j = 0; j < 46; j++) {
                const u = j/46, x = (span+u-.5)*3.54;
                const y = 5.26-4*u*(1-u)*(span === 0 ? .54 : .69);
                const z = .85+.13*sin(PI*u);
                for (let k = 0; k < 4; k++) {
                    needle(k%2 ? 0x7b995c : 0x506447,x,y+rand()*.1-.05,z+rand()*.09,
                        .24,.32,1,rand()*6,rand()-.5);
                }
                const loop = .075*sin(6*PI*u);
                berry(gold,x,y+loop,z+.14,.042);
                if (j%2 === 0) bulb(x,y+loop,z+.17);
                if (j%5 === 0) bauble(j%10 ? red : gold,x,y-.12,z+.08,.093);
                if (j === 0) bow(x,y-.07,z+.15,.59);
            }
        }
    }

    function room() {
        const parquet = texture('parquet');
        parquet.repeat.set(6,4);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(24,16),
            new THREE.MeshPhongMaterial({ map: parquet, shininess: 15, specular: 0x654331 }));
        floor.rotation.x = -PI/2;
        floor.position.z = 8;
        scene.add(floor);
        const plaster = texture('plaster');
        const wall = new THREE.MeshPhongMaterial({
            map: plaster, bumpMap: plaster, bumpScale: .038, color: 0xb69b77, specular: 0x090704,
        });
        masonry(wall,4.875,4,-.12,14.25,8,.22,2.4);
        masonry(wall,-8.375,4,-.12,7.25,8,.22,2.4);
        masonry(wall,-3.5,6,-.12,2.5,3.8,.22,2.4);
        for (let i = -16; i <= 16; i++) {
            timber(0x9e7858,i*.7,.51,.04,.69,1.02,.12);
            timber(0xc78652,i*.7+.34,.5,.11,.065,1,.06);
        }
        for (const y of [.11, .97, 5.2]) timber(0xb77348, 0, y, .14, 22, .15, .18);
        shade(0, 3.46, 2.2, .22, 4.65, 6.1, 1);
        const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.6,4.24),
            new THREE.MeshLambertMaterial({ map: texture('rug') }));
        rug.rotation.x = -PI/2;
        rug.position.set(0,.026,3.83);
        scene.add(rug);
        // Upholstered reading chair and cushion.
        shadow(-4.31, 2.2, 3.2, 2.7);
        shadow(-2.91, 2.16, 1.4, 1.24);
        for (const x of [-4.94, -3.68]) {
            for (const z of [1.65, 2.64]) turned(0xac7751, x, .19, z, .16, .38);
            seat(0x992130, x, .79, 2.16, .36, .86, 1.56);
            arm(0xb72d38, x, 1.08, 2.15, .48, .4, 1.64);
            for (let j = 0; j < 9; j++) {
                studs(0xa47846,x,.48+j*.068,2.944,.03);
            }
        }
        const tufted = texture('tufted');
        const back = new THREE.Mesh(new RoundedBoxGeometry(1.66,1.81,.48,6,.22),
            new THREE.MeshPhongMaterial({
                map: tufted, bumpMap: tufted, bumpScale: .036, color: 0xb62832, specular: 0x090404,
            }));
        back.position.set(-4.31,1.21,1.56);
        back.rotation.x = -.14;
        scene.add(back);
        seat(0xb92f37, -4.31, .56, 2.27, 1.38, .52, 1.4);
        cushion(0xffffff, -4.22, 1.22, 1.98, .82, .82, .38, -.23, .16, -.25);
        turned(0xbb8861, -2.91, .41, 2.16, .14, .82);
        for (const y of [.08,.8]) turned(0xb17e58, -2.91, y, 2.16, y < .1 ? .57 : 1, .1);
        for (const y of [.16,.64,.73]) turned(0xd0a279,-2.91,y,2.16,.22,.043);
        brass(gold,-2.91,.775,2.16,1.01,.012);
        tube(cream, -2.85, .99, 2.2, .26, .28);
        tube(dark, -2.85, 1.13, 2.2, .22, .01);
        ribbon(cream, -2.72, 1, 2.2, .21, .22, .18);
        const vapor = new THREE.Mesh(new THREE.PlaneGeometry(.71,.81).translate(0,.405,0),
            new THREE.ShaderMaterial({
                vertexShader: billboardVertex, fragmentShader: steamFragment, uniforms: steam,
                transparent: true, depthWrite: false,
            }));
        vapor.position.set(-2.85,1.135,2.2);
        scene.add(vapor);
    }

    function windowView() {
        const sky = new THREE.Mesh(new THREE.PlaneGeometry(30,18),
            new THREE.MeshBasicMaterial({ map: texture('dusk') }));
        sky.position.set(-3.5,4,-9);
        scene.add(sky);
        const moon = new THREE.Mesh(new THREE.PlaneGeometry(3.08,3.08), new THREE.ShaderMaterial({
            vertexShader: billboardVertex, fragmentShader: moonFragment,
            uniforms: { lunarMap: { value: texture('moon') } },
            transparent: true, depthWrite: false,
        }));
        moon.renderOrder = -1;
        moon.position.set(-5.46,4.48,-5.8);
        scene.add(moon);
        for (let i = 0; i < 36; i++) {
            const x = rand()*16-11, z = -2-rand()*5, h = 1+rand()*2.2;
            for (let j = 0; j < 24; j++) {
                const w = h*(.27-j*.009);
                const side = j%2 ? 1 : -1;
                winter(j%3 ? 0x204a7f : 0x6ea2ff, x+side*w*.46, h*(.14+j*.036), z+rand()*.07, w*1.6, w*2.35, 1, side*1.9);
            }
        }
        for (const x of [-4.75,-3.5,-2.25]) timber(0xa87251, x, 2.54, .08, x === -3.5 ? .075 : .2, 3.24, .24);
        for (const y of [1,2.55,4.1]) timber(0xa87251, -3.5, y, .1, 2.78, y === 2.55 ? .08 : .2, .28);
        timber(0xd19865, -3.5, 1.03, .24, 3, .12, .5);
        for (const side of [-1,1]) {
            for (let i = 0; i < 5; i++) {
                velvet(i%2 ? 0xc68573 : 0xffffff, -3.5+side*(1.07+i*.12), 2.49, .31+sin(i)*.08, .21, 3.54);
            }
        }
        for (let i = 0; i <= 36; i++) greenery(-5+i/12, 4.32-.28*sin(i*PI/36), .5, i);
    }

    // Preserve the scale of the masonry as it wraps the jambs and lintel.
    function masonry(material, x, y, z, w, h, d, tile) {
        const geometry = new THREE.BoxGeometry(w,h,d);
        const { position, normal, uv } = geometry.attributes;
        for (let i = 0; i < uv.count; i++) {
            const u = normal.getX(i) ? position.getZ(i)+z : position.getX(i)+x;
            const v = normal.getY(i) ? position.getZ(i)+z : position.getY(i)+y;
            uv.setXY(i, u/tile, v/tile);
        }
        const mesh = new THREE.Mesh(geometry,material);
        mesh.position.set(x,y,z);
        scene.add(mesh);
    }

    function hearth() {
        shadow(0, .87, 5.8, 2.5);
        const stone = new THREE.MeshPhongMaterial({
            map: texture('fieldstone'), normalMap: texture('fieldstone-normal', true),
            normalScale: new THREE.Vector2(1.3,1.3), specular: 0x17130d,
        });
        const brick = texture('brick');
        const lining = new THREE.MeshPhongMaterial({ map: brick, bumpMap: brick, bumpScale: .055, color: 0xa57b63 });
        masonry(stone,0,5,.3,3.54,5.6,.64,3.75);
        masonry(stone,0,1.97,.55,3.64,.42,1.1,3.75);
        masonry(stone,0,.115,.85,3.99,.23,1.7,2.4);
        masonry(lining,0,1,.28,2,1.8,.14,1.65);
        // Soft contact under the boughs, leaving the center open to firelight.
        for (let i = 0; i < 16; i++) {
            const a = i*PI/8;
            shade(0,.65*cos(a),3.53+.65*sin(a),.63,.57,.72,1,a);
        }
        shade(0, 0, 2.11, 1.109, 5.2,.92,1);
        box(0x211718,0,1.73,1.102,2.07,.15,.13);
        for (const side of [-1,1]) {
            masonry(stone,side*1.38,.99,.55,.88,1.54,1.1,3.75);
            masonry(lining,side*.93,1,.65,.05,1.53,.84,1.65);
            box(0x211718,side*.942,.96,1.103,.14,1.48,.13);
            timber(0xb8724d, side*1.52, 1.94, 1.11, .21, .53, .25);
            for (let i = 0; i < 13; i++) greenery(side*(1.79+.08*sin(i*.36)),2.22-i*.087,1.24,i);
        }
        timber(0x925439, 0, 2.22, .74, 3.96, .24, 1.27);
        timber(0xbd8154, 0, 2.34, .74, 4.05, .07, 1.32);
        for (let i = 0; i <= 48; i++) greenery(i/12-2, 2.34-.18*Math.abs(sin(i*PI/24)), 1.41, i);
        const stocking = stockingGeometry();
        const socks = ['spruce-knit','cranberry'].map(name => batch(stocking, new THREE.MeshPhongMaterial({
            map: texture(name), bumpMap: knit, bumpScale: .012, specular: 0x0b0705, side: THREE.DoubleSide,
        })));
        const embroidery = new THREE.MeshLambertMaterial({
            map: texture('monograms'), alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -1,
        });
        for (const [i,initial] of [...'ACMP'].entries()) {
            const x = [-1.43,-.91,1,1.52][i];
            const y = 2.11-.09*(i%2);
            ribbon(red,x+.12,y+.062,1.57,.11,.25,.09,-.18);
            const roll = .08+rand()*.19, yaw = i%2 ? -.15 : .24;
            socks[i%2](0xffffff,x,y,1.61,.94,1,1,roll,yaw);
            const letter = new THREE.Mesh(stockingGeometry(initial),embroidery);
            letter.position.set(x,y,1.61);
            letter.scale.x = .94;
            letter.rotation.set(0,yaw,roll,'YXZ');
            scene.add(letter);
        }
        for (let i = 0; i < 60; i++) {
            const a = i*PI/30;
            greenery(.65*cos(a), 3.57+.65*sin(a), .73, i);
        }
        bow(0, 2.96, 1, .67);
        for (const side of [-1,1]) {
            for (let i = 0; i < 3; i++) {
                const x = side*(1.11+i*.27), h = [.31,.59,.22][i];
                brass(gold,x,2.415,1,.238,.078);
                brass(gold,x,2.43+h/2,1,.053,h);
                for (const offset of [.08,h-.06]) bauble(gold,x,2.43+offset,1,.12,.143,.12);
                brass(gold,x,2.43+h,1,.166,.043);
                wax(i === 1 ? red : cream,x,2.64+h,1,.097,.4);
                tube(dark,x,2.86+h,1,.009,.048);
                candle(x,2.865+h,1);
            }
        }
        for (const side of [-1,1]) {
            log(0x795952, 0, .472, 1.02+side*.134, .201, 1.48, .21, PI/2+side*.074, side*.074);
            box(0x20151a, side*.59, .37, 1.436, .046, .34, .051);
            oval(0x312123, side*.59, .55, 1.436, .088);
        }
        log(0x8e6354, .04,.657,.956,.217,1.24,.23,1.49,.053);
        box(0x20151a, 0, .325, 1.436, 1.36, .05, .051);
        for (let i = 0; i < 100; i++) {
            shine(i%2 ? 0xff6008 : 0xad2006, rand()*1.5-.75, .22+rand()*.075, 1+rand()*.42, rand()*.087+.02, .04, .08);
        }
    }

    function tree() {
        const x = 3.39, z = 1.68;
        shadow(x, z, 4.7, 4.7);
        tube(wood, x, .5, z, .34, 1);
        tube(red, x, .045, z, 3.29, .065);
        cone(0x091e11, x, 2.44, z, 2.29, 3.78);
        for (let level = 0; level < 21; level++) {
            const y = .65+level*.168, r = 1.42-level*.061;
            for (let i = 0; i < 94*r+12; i++) {
                const a = i*2.4+level, radius = r*(.62+rand()*.4);
                const s = .22+rand()*.19+r*.23;
                needle([0x689457,0xb7bf89,0x67855b][i%3], x+radius*sin(a),
                    y+rand()*.21, z+radius*cos(a), s*.83, s, 1, (rand()-.5)*3.9, a, rand()*1.5-.25);
            }
            for (let i = 0; i < 42*r; i++) {
                const a = i*PI/(21*r)+level+rand()*.13, radius = r*(.94+rand()*.14)+.04;
                const px = x+radius*sin(a), pz = z+radius*cos(a);
                const py = y+rand()*.21+.063*sin(4*a+level);
                if (i%6 === 0) {
                    const diameter = .09+rand()*.119;
                    bauble([red,gold,cream,0xa51116][(i+level)%4], px, py, pz, diameter);
                    brass(gold, px, py+diameter*.5, pz, .04, .035);
                } else {
                    bulb(px, py, pz);
                }
            }
        }
        const topper = new THREE.Mesh(starGeometry(), new THREE.MeshPhongMaterial({
            vertexColors: true, envMap: reflection, reflectivity: .46,
            combine: THREE.AddOperation, specular: 0xffdf8a, shininess: 72, emissive: 0x512802,
        }));
        const crown = 4.45, front = z+.23;
        topper.position.set(x,crown,front);
        scene.add(topper);
        for (let i = 0; i < 8; i++) {
            const a = (i+.5)*PI/4;
            brass(gold,x+.116*sin(a),crown+.116*cos(a),front-.018,.011,.16,.011,-a);
            berry(gold,x+.196*sin(a),crown+.196*cos(a),front-.018,.026);
        }
        brass(gold,x,4.19,z+.09,.069,.29);
        ribbon(gold,x,crown,front+.111,.144,.144,.094);
        shine(0xffedbd,x,crown,front+.134,.067);
        bulb(x,crown,front+.174);
        for (let i = 0; i < 9; i++) {
            const a = i*.45-1.8, px = x+1.48*sin(a), pz = z+1.55*cos(a);
            const w = .39+rand()*.31, h = .28+rand()*.62;
            shadow(px, pz, w*2.35, w*2.35);
            const c = i%2 ? 0xffffff : [0xff4040,cream,0x49bd85][i%3], trim = i%3 ? gold : red;
            const wrap = i%2 ? gift : paper;
            const yaw = rand()*.85-.4;
            wrap(c, px, h/2, pz, w, h, w, 0, yaw);
            wrap(c, px, h, pz, w+.02, .059, w+.02, 0, yaw);
            satin(trim, px, h/2+.02, pz, .056, h+.04, w+.025, 0, yaw);
            satin(trim, px, h/2+.02, pz, w+.025, h+.045, .056, 0, yaw);
            for (const side of [-1,1]) ribbon(trim, px+side*.08, h+.083, pz, .21, .091, .22, side*.48);
        }
    }
    room();
    windowView();
    hearth();
    tree();
    ceilingGarland();
    batches.forEach(make => make());
    return { char, steam };
}
