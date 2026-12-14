/*
    ChristmasRoom.js - batch the room by geometry and surface finish.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CHRISTMAS } from '../config.js';
import { PartKit, boardGeometry } from './ChristmasParts.js';
import {
    billboardVertex, fireVertex, moonFragment, frostFragment, paintingFragment, shadowVertex, shadowFragment,
    steamFragment,
} from '../shaders/Christmas.js';

const red = 0xa00918, gold = 0xf4c879, cream = 0xffedc4;
const wood = 0x633222, dark = 0x321920;
const { sin, cos, PI } = Math;

// Presents stand well apart: small ones tucked under the boughs inside the
// train's oval, larger ones outside it. Angles run from the front (+z).
export function presentLayout(tree = CHRISTMAS.tree, [a, b] = CHRISTMAS.train.radii) {
    let seed = 11;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const spots = [[-1.3,.64],[-.66,.66],[0,.68],[.62,.66],[1.22,.64],[1.85,.62],
        [-.62,1.36],[.12,1.42],[.85,1.34],[1.5,1.27]];
    return spots.map(([angle, k], i) => {
        const inner = k < 1;
        return {
            x: tree.x+k*a*sin(angle), z: tree.z+k*b*cos(angle),
            w: inner ? .28+rand()*.12 : .34+rand()*.18,
            h: inner ? .2+rand()*.2 : .28+rand()*.36,
            yaw: rand()*.8-.4, round: i === 3 || i === 8,
        };
    });
}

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
    // Boards are merged rather than instanced so each keeps grain at the
    // room's scale, running along its length, with softened edges.
    const boards = new PartKit();
    const boardFinish = new THREE.MeshPhongMaterial({
        map: oak, bumpMap: oak, bumpScale: .01, vertexColors: true, shininess: 34, specular: 0x2b1d13,
    });
    let grain = 1;
    function timber(color, x, y, z, w, h, d, yaw = 0, bevel = .012) {
        const geometry = boardGeometry(w, h, d, .95, grain++, bevel);
        boards.add(boardFinish, geometry, color, x, y, z, 1, 1, 1, 0, yaw);
        geometry.dispose();
    }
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
    const book = batch(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial({
        bumpMap: knit, bumpScale: .004, shininess: 16, specular: 0x231810,
    }));
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(.35, .26, 1, 0);
    leafShape.quadraticCurveTo(.35, -.26, 0, 0);
    const leaf = batch(new THREE.ShapeGeometry(leafShape, 6).rotateX(-PI/2), new THREE.MeshPhongMaterial({
        side: THREE.DoubleSide, shininess: 30, specular: 0x2a1410,
    }));
    const gloss = new THREE.MeshPhongMaterial({
        shininess: 70, specular: 0x5a4a40, envMap: reflection, combine: THREE.AddOperation, reflectivity: .05,
    });
    const paint = batch(new THREE.CylinderGeometry(.5, .5, 1, 20), gloss);
    const lacquer = batch(new THREE.BoxGeometry(), gloss);
    const icing = batch(new THREE.SphereGeometry(.5, 12, 8), new THREE.MeshPhongMaterial({
        shininess: 45, specular: 0x6a6a6a,
    }));
    const glowing = batch(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    // Gold leaf: the reflection is tinted by the gilt rather than added over it.
    const gilt = batch(new THREE.BoxGeometry(), new THREE.MeshPhongMaterial({
        envMap: reflection, combine: THREE.MultiplyOperation, reflectivity: .45,
        shininess: 55, specular: 0xb58a3c,
    }));
    const frost = { warmth: { value: 0 } };
    const picture = { lamp: { value: 1 }, glow: { value: 0 } };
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
            timber(0x9e7858,i*.7,.51,.04,.69,1.02,.12,0,.004);
            timber(0xc78652,i*.7+.34,.5,.11,.065,1,.06,0,.008);
            // Raised field with a chamfered border inside each panel.
            timber(0xa47c5a,i*.7,.54,.1,.52,.58,.02,0,.004);
            timber(0xb08664,i*.7,.54,.11,.44,.5,.02,0,.006);
        }
        for (const y of [.11, .97, 5.2]) timber(0xb77348, 0, y, .14, 22, .15, .18);
        timber(0xc58a5a, 0, 1.055, .2, 22, .022, .1, 0, .01);
        shade(0, CHRISTMAS.tree.x+.07, 2.2, .22, 4.65, 6.1, 1);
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
        windowFrame(-3.5, -4.75, -2.25, 1.09, 4.1);
        for (const side of [-1,1]) {
            for (let i = 0; i < 5; i++) {
                velvet(i%2 ? 0xc68573 : 0xffffff, -3.5+side*(1.07+i*.12), 2.49, .31+sin(i)*.08, .21, 3.54);
            }
        }
        for (let i = 0; i <= 36; i++) greenery(-5+i/12, 4.32-.28*sin(i*PI/36), .5, i);
    }

    // A double-hung sash window: lined reveals, moulded casing with a cornice,
    // a nosed stool, and two sashes of six panes, each pane frosted.
    function windowFrame(c, left, right, bottom, top) {
        const stain = 0xa87251, liner = 0xb98762, sashColor = 0x9d6545;
        const width = right-left;
        for (const side of [-1,1]) {
            const edge = side < 0 ? left : right;
            timber(liner, edge-side*.025, (bottom+top)/2, -.11, .05, top-bottom, .24, 0, .006);
            timber(stain, edge+side*.08, (bottom+top+.2)/2, .03, .19, top-bottom+.2, .07);
            timber(0x94603f, edge+side*.19, (bottom+top+.2)/2, .045, .035, top-bottom+.2, .095, 0, .01);
        }
        timber(liner, c, top-.025, -.11, width, .05, .24, 0, .006);
        timber(stain, c, top+.1, .03, width+.45, .2, .07);
        timber(0x94603f, c, top+.215, .05, width+.52, .03, .1, 0, .01);
        timber(0xb47b55, c, top+.265, .07, width+.62, .07, .14, 0, .02);
        // Stool with a rounded nose, and the apron under it.
        timber(0xc58d5f, c, bottom-.025, .11, width+.5, .05, .42, 0, .022);
        timber(stain, c, bottom-.11, .07, width+.3, .12, .03, 0, .008);

        const inside = width-.1, sashTop = top-.05, meet = (bottom+sashTop)/2;
        const panes = [];
        for (const [low, high, z] of [[bottom, meet+.03, -.045], [meet-.03, sashTop, -.1]]) {
            const h = high-low;
            for (const side of [-1,1]) timber(sashColor, c+side*(inside/2-.04), (low+high)/2, z, .08, h, .05, 0, .008);
            const lowRail = z > -.07 ? .1 : .06;
            timber(sashColor, c, low+lowRail/2, z, inside, lowRail, .05, 0, .008);
            timber(sashColor, c, high-.035, z, inside, .07, .05, 0, .008);
            const glass = { x0: c-inside/2+.08, x1: c+inside/2-.08, y0: low+lowRail, y1: high-.07, z: z-.012 };
            const cellW = (glass.x1-glass.x0)/3;
            for (const i of [1,2]) {
                timber(sashColor, glass.x0+i*cellW, (glass.y0+glass.y1)/2, z+.004, .03, glass.y1-glass.y0, .032, 0, .006);
            }
            timber(sashColor, c, (glass.y0+glass.y1)/2, z+.004, glass.x1-glass.x0, .03, .032, 0, .006);
            panes.push(glass);
        }
        panes.forEach((glass, i) => {
            const w = glass.x1-glass.x0, h = glass.y1-glass.y0;
            const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
                vertexShader: fireVertex, fragmentShader: frostFragment, transparent: true, depthWrite: false,
                uniforms: {
                    size: { value: new THREE.Vector2(w, h) }, panes: { value: new THREE.Vector2(3, 2) },
                    warmth: frost.warmth, seed: { value: i*3.7+1 },
                },
            }));
            pane.position.set((glass.x0+glass.x1)/2, (glass.y0+glass.y1)/2, glass.z);
            pane.renderOrder = -.5;
            scene.add(pane);
        });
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
        const { x, z } = CHRISTMAS.tree;
        shadow(x, z, 4.7, 4.7);
        tube(wood, x, .5, z, .34, 1);
        tube(red, x, .045, z, 2.5, .05);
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
        presentLayout().forEach(({ x: px, z: pz, w, h, yaw, round }, i) => {
            shadow(px, pz, w*2.1, w*2.1);
            const c = i%2 ? 0xffffff : [0xff4040,cream,0x49bd85][i%3], trim = i%3 ? gold : red;
            if (round) {
                // A hatbox in brocade with a lid and a band.
                velvet([0xffb0a8,0xb8f0c8][i%2], px, h/2, pz, w*1.05, h, w*1.05);
                brass(trim, px, h+.012, pz, w*1.12, .05, w*1.12);
                satin(trim, px, h*.5, pz, .04, h+.02, w*1.08, 0, yaw);
            } else {
                const wrap = i%2 ? gift : paper;
                wrap(c, px, h/2, pz, w, h, w, 0, yaw);
                wrap(c, px, h, pz, w+.02, .059, w+.02, 0, yaw);
                satin(trim, px, h/2+.02, pz, .056, h+.04, w+.025, 0, yaw);
                satin(trim, px, h/2+.02, pz, w+.025, h+.045, .056, 0, yaw);
            }
            const top = h+(round ? .04 : .03);
            const along = new THREE.Vector2(cos(yaw), -sin(yaw));
            for (const side of [-1,1]) {
                ribbon(trim, px+side*.075*along.x, top+.05, pz+side*.075*along.y, .2, .09, .21, side*.5, yaw);
                // Tails fall from the knot across the lid.
                satin(trim, px+side*.06*along.y, top+.004, pz-side*.06*along.x+.04, .04, .008, .16, 0, yaw+side*.5);
            }
            oval(trim === gold ? 0xd9a441 : 0xb3101a, px, top+.045, pz, .06, .05, .06);
        });
    }
    function poinsettia(x, y, z, s) {
        brass(0xd8a64a, x, y+.09*s, z, .24*s, .18*s, .24*s);
        brass(gold, x, y+.18*s, z, .27*s, .025*s, .27*s);
        tube(0x2a1a12, x, y+.185*s, z, .22*s, .01);
        for (let i = 0; i < 11; i++) {
            const a = i*2.4+rand()*.3;
            leaf(0x2f6a34, x, y+.2*s, z, .26*s, 1, .26*s, .22+rand()*.15, a);
        }
        for (let layer = 0; layer < 2; layer++) {
            for (let i = 0; i < 8; i++) {
                const a = i*PI/4+layer*.39+rand()*.2;
                const l = (layer ? .15 : .21)*s*(.85+rand()*.3);
                leaf(layer ? 0xd0121e : 0xb30d18, x, y+(.22+.025*layer)*s, z, l, 1, l, .3+.25*layer+rand()*.15, a);
            }
        }
        for (let i = 0; i < 6; i++) berry(i%2 ? 0xe2c23a : 0x6a8a2a, x+(rand()-.5)*.04*s, y+.26*s, z+(rand()-.5)*.04*s, .018*s);
    }

    // A walnut bookcase left of the window: books, a lantern, a picture and
    // a bowl of baubles, a poinsettia on top and greenery along the cornice.
    function bookcase() {
        const x = -6.4, z = .46, w = 1.5, h = 2.35, d = .42;
        const walnut = 0x7d4c31;
        shadow(x, z+.15, w+.6, .9);
        for (const side of [-1,1]) timber(walnut, x+side*(w/2-.02), h/2, z, .045, h, d, 0, .008);
        timber(0x4a2b1d, x, h/2+.02, z-d/2+.012, w-.06, h-.1, .02, 0, .004);
        timber(walnut, x, .06, z+.01, w-.04, .12, d-.03, 0, .01);
        timber(walnut, x, h+.02, z, w+.06, .045, d+.04, 0, .01);
        timber(0x8c5a3a, x, h+.07, z+.01, w+.14, .06, d+.1, 0, .02);
        const shelves = [.135, .62, 1.1, 1.58, 2.04];
        for (const y of shelves) timber(0x86553a, x, y, z+.01, w-.06, .03, d-.04, 0, .006);
        const spines = [0x7a1b1e,0x1f4a35,0x23324f,0x6b4a2a,0xd8c8a6,0x4c1c2e,0x8a6a2a,0x2d2a26,0x9b3a24];
        const left = x-w/2+.06, right = x+w/2-.06;
        // Fill a shelf with upright books; leave room for an ornament.
        function books(y, from, to, lean = 0) {
            let px = from;
            while (px < to) {
                const t = .028+rand()*.035, bh = .22+rand()*.15, bd = .17+rand()*.07;
                if (px+t > to) break;
                const color = spines[Math.floor(rand()*spines.length)];
                const bz = z-d/2+.03+bd/2;
                book(color, px+t/2, y+.015+bh/2, bz, t, bh, bd);
                for (const f of [.13, .87]) {
                    if (rand() < .7) book(0xd9b25c, px+t/2, y+.015+bh*f, bz+bd/2+.001, t*.92, .007, .004);
                }
                px += t+.002;
            }
            if (lean) {
                const t = .035, bh = .3;
                book(spines[2], px+.08, y+.015+bh/2*cos(lean), z-.02, t, bh, .2, -lean);
            }
        }
        books(shelves[0], left, right-.42);
        for (let i = 0; i < 3; i++) {
            book(spines[(i*4)%spines.length], right-.22, shelves[0]+.035+i*.04, z-.02, .36-i*.04, .04, .24-i*.02, 0, .2*i-.2);
        }
        books(shelves[1], left+.32, right);
        lacquer(red, left+.14, shelves[1]+.11, z-.02, .2, .2, .2, 0, .3);
        lacquer(gold, left+.14, shelves[1]+.11, z-.02, .21, .21, .04, 0, .3);
        books(shelves[2], left, right-.5, .18);
        // Bowl of baubles.
        brass(0xc8a050, right-.24, shelves[2]+.05, z-.03, .3, .07, .3);
        for (let i = 0; i < 6; i++) {
            const a = i*PI/3;
            bauble([red,gold,0x2c6b45][i%3], right-.24+.08*cos(a), shelves[2]+.11, z-.03+.08*sin(a), .085);
        }
        bauble(red, right-.24, shelves[2]+.15, z-.03, .09);
        books(shelves[3], left+.5, right);
        // Brass candle lantern.
        const lx = left+.2, ly = shelves[3]+.015;
        brass(gold, lx, ly+.015, z-.04, .2, .03, .2);
        for (const sx of [-1,1]) for (const sz of [-1,1]) brass(gold, lx+sx*.085, ly+.15, z-.04+sz*.085, .014, .27, .014);
        brass(gold, lx, ly+.3, z-.04, .22, .03, .22);
        cone(0xc89a48, lx, ly+.37, z-.04, .2, .12, .2);
        wax(cream, lx, ly+.1, z-.04, .07, .13);
        candle(lx, ly+.165, z-.04);
        // A small framed winter scene on the top shelf.
        const art = new THREE.Mesh(new THREE.PlaneGeometry(.3, .38), new THREE.MeshLambertMaterial({ map: texture('dusk') }));
        art.position.set(x+.36, shelves[4]+.215, z-.1);
        art.rotation.x = -.12;
        scene.add(art);
        lacquer(gold, x+.36, shelves[4]+.215, z-.115, .38, .46, .02, 0, 0, -.12);
        books(shelves[4], left, x+.12);
        poinsettia(x-.35, h+.1, z, 1.25);
        for (let i = 0; i <= 14; i++) greenery(x-w/2+i*w/14, h+.1, z+d/2, i);
    }

    function nutcracker(x, y, z, jacket, trousers, hat, yaw) {
        const at = (dx, dy, dz) => [x+dx*cos(yaw)+dz*sin(yaw), y+dy, z-dx*sin(yaw)+dz*cos(yaw)];
        const skin = 0xf0c7a0;
        paint(0x1f5a36, ...at(0,.016,0), .16, .032, .16);
        brass(gold, ...at(0,.034,0), .165, .006, .165);
        for (const side of [-1,1]) {
            paint(0x151112, ...at(side*.028,.075,.004), .044, .08, .05);
            paint(trousers, ...at(side*.026,.16,0), .04, .11, .04);
        }
        paint(jacket, ...at(0,.28,0), .11, .15, .1);
        paint(0x151112, ...at(0,.215,0), .114, .018, .104);
        lacquer(gold, ...at(0,.215,.052), .022, .02, .006, 0, yaw);
        for (const dy of [.245,.28,.315]) berry(gold, ...at(0,dy,.05), .014);
        for (const side of [-1,1]) {
            berry(gold, ...at(side*.058,.345,0), .04, .016, .04);
            paint(jacket, ...at(side*.068,.28,.004), .03, .13, .03);
            berry(skin, ...at(side*.068,.208,.01), .03);
        }
        brass(gold, ...at(.068,.26,.03), .008, .2, .008);
        paint(skin, ...at(0,.39,0), .082, .09, .082);
        icing(0xffffff, ...at(0,.362,.024), .086, .06, .05);
        icing(0xffffff, ...at(0,.392,.038), .05, .016, .02);
        for (const side of [-1,1]) {
            berry(0x151112, ...at(side*.017,.408,.04), .012);
            berry(0xe07a74, ...at(side*.026,.393,.036), .018);
        }
        berry(skin, ...at(0,.397,.044), .02);
        paint(hat, ...at(0,.49,0), .088, .13, .088);
        brass(gold, ...at(0,.43,0), .092, .016, .092);
        brass(gold, ...at(0,.555,0), .092, .006, .092);
        icing(0xffffff, ...at(0,.575,0), .035, .045, .035);
    }

    // The gingerbread house: cookie walls with iced eaves, gumdrops, a door
    // with candy-cane posts and windows lit from inside.
    function gingerbread(x, y, z) {
        const cookie = 0xa5622d, sugar = 0xffffff;
        icing(sugar, x, y+.008, z, .62, .03, .46);
        const profile = new THREE.Shape([
            new THREE.Vector2(-.19, 0), new THREE.Vector2(.19, 0), new THREE.Vector2(.19, .22),
            new THREE.Vector2(0, .36), new THREE.Vector2(-.19, .22),
        ]);
        const plaster = texture('plaster');
        const house = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: .3, bevelEnabled: false }),
            new THREE.MeshPhongMaterial({ color: cookie, bumpMap: plaster, bumpScale: .02, shininess: 10 }));
        house.position.set(x, y+.02, z-.15);
        scene.add(house);
        const pitch = Math.atan2(.14, .19), slope = Math.hypot(.14, .19)+.06;
        for (const side of [-1,1]) {
            const cx = x+side*.095, cy = y+.02+.29+.015;
            lacquer(0x8f4f22, cx, cy, z, slope, .025, .38, -side*pitch);
            lacquer(sugar, cx-side*.004, cy+.016, z, slope-.03, .014, .36, -side*pitch);
            for (let i = 0; i < 12; i++) {
                icing(sugar, x+side*.212, y+.228, z-.17+i*.031, .024, .04+.02*((i*5)%3), .024);
            }
            for (let i = 0; i < 4; i++) {
                berry([0xd2192b,0x2f9a4a,0xf0c43a,0xffffff][(i+side+2)%4], x+side*(.04+i*.042), y+.38-i*.031, z+.19, .03);
            }
            // Side windows.
            glowing(0xffc46a, x+side*.191, y+.13, z-.06, .002, .06, .06);
            glowing(0xffc46a, x+side*.191, y+.13, z+.07, .002, .06, .06);
        }
        for (let i = 0; i < 7; i++) berry([0xd2192b,0x2f9a4a,0xffffff][i%3], x, y+.395, z-.15+i*.05, .032);
        lacquer(cookie, x+.08, y+.42, z-.05, .05, .1, .05);
        icing(sugar, x+.08, y+.47, z-.05, .065, .025, .065);
        // Front: door, posts and two windows with iced frames.
        lacquer(0x6a3415, x, y+.1, z+.152, .08, .13, .006);
        for (const side of [-1,1]) {
            for (let i = 0; i < 5; i++) paint(i%2 ? sugar : 0xd2192b, x+side*.055, y+.03+i*.024, z+.17, .016, .024, .016);
            glowing(0xffc46a, x+side*.12, y+.14, z+.151, .06, .06, .002);
            lacquer(sugar, x+side*.12, y+.14, z+.153, .07, .008, .004);
            lacquer(sugar, x+side*.12, y+.14, z+.153, .008, .07, .004);
            icing(sugar, x+side*.12, y+.105, z+.16, .08, .014, .02);
        }
        icing(sugar, x, y+.215, z+.155, .05, .014, .02);
        for (let i = 0; i < 9; i++) berry([0xd2192b,0x2f9a4a,0xf0c43a][i%3], x-.2+i*.05, y+.025, z+.2, .026);
    }

    // A walnut sideboard right of the tree: drawers above panelled doors,
    // with a tartan runner, the gingerbread house and two nutcrackers.
    function sideboard() {
        const x = 7.3, z = .52, w = 2.1, d = .52;
        const walnut = 0x7d4c31;
        shadow(x, z+.12, w+.5, .95);
        for (const sx of [-1,1]) for (const sz of [-1,1]) turned(0x5e3622, x+sx*(w/2-.07), .08, z+sz*(d/2-.06), .07, .16);
        timber(walnut, x, .18, z, w, .04, d, 0, .01);
        for (const side of [-1,1]) timber(walnut, x+side*(w/2-.02), .54, z, .045, .74, d, 0, .008);
        timber(0x4a2b1d, x, .54, z-d/2+.012, w-.06, .74, .02, 0, .004);
        timber(0x8c5a3a, x, .935, z+.01, w+.1, .045, d+.08, 0, .02);
        timber(walnut, x, .895, z+.005, w-.02, .04, d, 0, .008);
        const front = z+d/2;
        for (let i = 0; i < 3; i++) {
            const dx = x+(i-1)*(w-.1)/3;
            timber(0x8a5537, dx, .79, front, (w-.12)/3-.02, .16, .03, 0, .01);
            studs(gold, dx-.09, .79, front+.022, .028);
            studs(gold, dx+.09, .79, front+.022, .028);
            brass(gold, dx, .795, front+.034, .012, .16, .012, PI/2);
        }
        timber(walnut, x, .7, front-.005, w-.06, .025, .03, 0, .006);
        for (const side of [-1,1]) {
            const dx = x+side*(w-.1)/4;
            timber(0x8a5537, dx, .44, front, (w-.12)/2-.02, .48, .03, 0, .01);
            timber(0x94603f, dx, .44, front+.016, (w-.12)/2-.2, .32, .02, 0, .012);
            timber(0x9d6a47, dx, .44, front+.024, (w-.12)/2-.27, .25, .02, 0, .012);
            studs(gold, x+side*.07, .5, front+.026, .032);
        }
        gift(0xffffff, x, .961, z+.04, w-.5, .006, .34);
        gift(0xffffff, x, .9, front+.046, w-.5, .12, .004);
        gingerbread(x, .964, z+.02);
        nutcracker(x-.72, .964, z+.05, 0xb3121f, 0xf3ead8, 0x151112, .25);
        nutcracker(x+.72, .964, z+.05, 0x22408a, 0xb3121f, 0xa3101c, -.25);
        for (let i = 0; i <= 10; i++) {
            const gx = x-.5+i*.1;
            if (Math.abs(gx-x) > .34) greenery(gx, 1.0, z-.12, i);
        }
    }

    // A gilt-framed winter landscape over the sideboard, lit by a brass
    // picture lamp, with a sprig of holly tied at the top.
    function painting(x, y) {
        const w = 1.44, h = .96, z = .03;
        shade(0, x, y-.06, .002, w+.7, h+.6, 1);
        const canvas = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
            vertexShader: fireVertex, fragmentShader: paintingFragment,
            uniforms: { aspect: { value: w/h }, canvasMap: { value: null }, useMap: { value: 0 }, ...picture },
        }));
        const uniforms = canvas.material.uniforms;
        uniforms.canvasMap.value = texture('painting', false, () => uniforms.useMap.value = 1);
        canvas.name = 'painting';
        canvas.position.set(x, y, z+.012);
        scene.add(canvas);
        // Linen slip, a deep cove and a beaded outer edge, mitred by overlap.
        for (const [inset, width, depth, color, mould] of [
            [.025, .05, .03, 0xcbbd9c, lacquer], [.1, .11, .055, 0x9a6a22, gilt],
            [.165, .03, .075, 0xd4a03e, gilt], [.18, .025, .06, 0x5e3a14, gilt],
        ]) {
            const ow = w+2*inset, oh = h+2*inset;
            for (const side of [-1,1]) {
                mould(color, x, y+side*(oh/2-width/2), z+depth/2-.01, ow, width, depth);
                mould(color, x+side*(ow/2-width/2), y, z+depth/2-.01, width, oh, depth);
            }
        }
        for (const sx of [-1,1]) for (const sy of [-1,1]) {
            studs(0xd8a848, x+sx*(w/2+.1), y+sy*(h/2+.1), z+.06, .06, .06, .03);
        }
        // Picture lamp: wall plate, arm and a hood glowing on its underside.
        brass(gold, x, y+h/2+.32, -.005, .1, .03, .1, 0, 0, PI/2);
        brass(gold, x, y+h/2+.3, .1, .014, .22, .014, 0, 0, PI/2);
        brass(gold, x, y+h/2+.27, .2, .06, .7, .06, PI/2);
        glowing(0xffdca0, x, y+h/2+.245, .2, .64, .004, .03);
        bow(x, y+h/2+.17, z+.09, .32);
        for (let i = 0; i < 9; i++) {
            const a = (i-4)*.32;
            leaf(i%3 ? 0x24562d : 0x31683a, x, y+h/2+.17, z+.08, .17, 1, .17, PI/2+a, 0, PI/2);
        }
        for (let i = 0; i < 5; i++) berry(0xc4101c, x+(i-2)*.028, y+h/2+.24+.012*(i%2), z+.13, .03);
    }

    room();
    windowView();
    hearth();
    tree();
    ceilingGarland();
    bookcase();
    sideboard();
    painting(7.3, 2.36);
    batches.forEach(make => make());
    boards.build(scene);
    return { char, steam, frost, picture, reflection, timber: oak };
}
