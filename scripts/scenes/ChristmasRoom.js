/*
    ChristmasRoom.js - batch the room by geometry and surface finish.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CHRISTMAS } from '../config.js';
import { PartKit, boardGeometry, mergeMeshes } from './ChristmasParts.js';
import { makeSnowman } from './ChristmasVisitors.js';
import {
    bowGeometry, caneGeometry, caneStripes, embroideredNames, fairIsleGlaze, laceDoily,
    heartGeometry, starCutGeometry, gingerbreadGeometry, crayonDrawing, candlestickGeometry,
    softGeometry, softSurface, polarBear, cottonWeave, sleighSilhouette,
} from './ChristmasTrimmings.js';
import {
    billboardVertex, fireVertex, moonFragment, frostFragment, paintingFragment, shadowVertex, shadowFragment,
    steamFragment,
} from '../shaders/Christmas.js';

const red = 0xa00918, gold = 0xf4c879, cream = 0xffedc4;
const wood = 0x633222, dark = 0x321920;
const { sin, cos, PI } = Math;

// Larger presents stand outside the train's oval; inside it a crowd of all
// sizes fills the floor around the trunk, low enough (bows included) to stay
// under the lowest boughs and clear of the cars. Angles run from the front (+z).
// A present's bow is lidBowScale times the unit lid bow (smaller on a small box);
// bowRise is how far its lid and the bow's loops rise above the box.
export const lidBowScale = .45;
export const bowRise = .215;
export function presentLayout(tree = CHRISTMAS.tree, [a, b] = CHRISTMAS.train.radii) {
    let seed = 11;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const placed = [];
    const fits = p => placed.every(q => Math.hypot(p.x-q.x, p.z-q.z) > (p.w+q.w)*Math.SQRT1_2+.05);
    for (const [angle, k] of [[-.62,1.36],[.12,1.42],[.85,1.34],[1.5,1.27]]) {
        placed.push({
            x: tree.x+k*a*sin(angle), z: tree.z+k*b*cos(angle),
            w: .34+rand()*.18, h: .28+rand()*.36, yaw: rand()*.8-.4, round: placed.length === 2,
        });
    }
    const highest = tree.boughs-bowRise-.02;
    for (let tries = 0; placed.length < 30 && tries < 5000; tries++) {
        const size = rand();
        const w = .13+.31*size**1.5;
        const reach = w*Math.SQRT1_2;
        // Favour the outer, visible part of the floor.
        const angle = rand()*2*PI, k = .25+.65*Math.sqrt(rand());
        const p = {
            x: tree.x+k*a*sin(angle), z: tree.z+k*b*cos(angle), w,
            h: Math.min(highest, .07+w*.65+rand()*.13), yaw: rand()*1.6-.8, round: rand() < .16,
        };
        const inside = [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]].every(([dx, dz]) =>
            Math.hypot((p.x+dx*reach-tree.x)/a, (p.z+dz*reach-tree.z)/b) < .88);
        if (inside && Math.hypot(p.x-tree.x, p.z-tree.z) > reach+.22 && fits(p)) placed.push(p);
    }
    return placed;
}

// Sweep a soft oval between the instep and heel seams. The cuff rolls over
// the leg; the final rings turn diagonally into the toe. UVs follow the yarn.
// With a name (its band in the atlas of `names` bands), only the front of the
// cuff is built, mapped to that band, for the embroidery.
function stockingGeometry(name = -1, names = 1) {
    const initial = name >= 0;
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
    const rows = initial ? 11 : 80, cols = initial ? 24 : 56;
    for (let j = 0; j <= rows; j++) {
        const t = (initial ? j+2 : j)/80, l = left.getPoint(t), r = right.getPoint(t);
        for (let i = 0; i <= cols; i++) {
            const u = (initial ? i+16 : i)/56, a = 2*PI*(u-.5);
            const across = .5+.5*sin(a);
            const x = l.x+(r.x-l.x)*across;
            const y = l.y+(r.y-l.y)*across;
            const rib = t < .18 ? .048*cos(32*a) : 0;
            const folds = .075*sin(a*5+y*16)+.055*sin(48*y+4*a);
            positions.push(x, -y+.009*cos(a*3+t*12)*(1-t), l.z*cos(a)*(1+rib+folds));
            if (initial) uvs.push(i/cols,1-(name+j/rows)/names);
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

// Three culls an InstancedMesh as a whole. A single visible berry can keep
// hundreds more on the other side of the room in the draw. For dense models,
// pack just the visible instances, preserving their order and original data.
function cullBatch(mesh) {
    const matrices = mesh.instanceMatrix.clone(), colors = mesh.instanceColor.clone();
    const matrix = new THREE.Matrix4();
    mesh.geometry.computeBoundingSphere();
    const bounds = Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, matrix);
        return mesh.geometry.boundingSphere.clone().applyMatrix4(matrix);
    });
    const slots = bounds.map((_, i) => i);
    // A cached whole-mesh sphere computed from a partial draw would be stale.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    return frustum => {
        let count = 0, changed = false;
        for (let i = 0; i < bounds.length; i++) {
            if (!frustum.intersectsSphere(bounds[i])) continue;
            if (slots[count] !== i) {
                mesh.instanceMatrix.copyAt(count, matrices, i);
                mesh.instanceColor.copyAt(count, colors, i);
                slots[count] = i;
                changed = true;
            }
            count++;
        }
        mesh.count = count;
        mesh.visible = count > 0;
        if (changed) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    };
}

// Each face of a BoxGeometry is its own grid of cells, in this order:
// +x, -x, +y, -y, +z, -z, each as [cells across, cells up].
function boxFaces({ widthSegments: w, heightSegments: h, depthSegments: d }) {
    return [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
}

/**
 * Rough masonry chips only the vertices within `rough` of a stone's edges
 * (`moved`). Inside that band each face of the box is flat, with one normal
 * and texture coordinates that run with position, so its grid of cells adds
 * triangles but no shape. Cover it with a few long triangles instead, fanned
 * onto the band's vertices so that no T-junction can open a crack. Vertices
 * stay where they are; only the triangles change.
 */
export function joinFlatCells(box, moved) {
    const { position, normal } = box.attributes;
    const indices = [];
    const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3(), n = new THREE.Vector3();
    let first = 0;
    for (const [gx, gy] of boxFaces(box.parameters)) {
        const at = (ix, iy) => first+ix+(gx+1)*iy;
        const cell = (ix, iy) => indices.push(at(ix, iy), at(ix, iy+1), at(ix+1, iy), at(ix, iy+1), at(ix+1, iy+1), at(ix+1, iy));
        // The vertices the chips left alone: a rectangle, inside the band.
        let x0 = gx, x1 = 0, y0 = gy, y1 = 0;
        for (let iy = 0; iy <= gy; iy++) {
            for (let ix = 0; ix <= gx; ix++) {
                if (moved[at(ix, iy)]) continue;
                x0 = Math.min(x0, ix); x1 = Math.max(x1, ix);
                y0 = Math.min(y0, iy); y1 = Math.max(y1, iy);
            }
        }
        let flat = x1 > x0 && y1 > y0;
        for (let iy = y0; flat && iy <= y1; iy++) {
            for (let ix = x0; ix <= x1; ix++) flat &&= !moved[at(ix, iy)];
        }
        for (let iy = 0; iy < gy; iy++) {
            for (let ix = 0; ix < gx; ix++) {
                if (!flat || ix < x0 || ix >= x1 || iy < y0 || iy >= y1) cell(ix, iy);
            }
        }
        if (flat) {
            // Rows of the rectangle run along its longer side.
            const across = x1-x0 >= y1-y0;
            const cols = across ? x1-x0 : y1-y0, rows = across ? y1-y0 : x1-x0;
            const v = (i, j) => across ? at(x0+i, y0+j) : at(x0+j, y0+i);
            n.fromBufferAttribute(normal, v(0, 0));
            // Wound as the face is, whichever way the rectangle was read.
            const triangle = (a, b, c) => {
                p.fromBufferAttribute(position, a);
                q.fromBufferAttribute(position, b).sub(p);
                r.fromBufferAttribute(position, c).sub(p);
                if (q.cross(r).dot(n) > 0) indices.push(a, b, c);
                else indices.push(a, c, b);
            };
            if (cols === 1) {
                cell(x0, y0);
            } else {
                // Fan the first and last columns onto the vertices up their
                // sides, and zig-zag across the columns between.
                for (let j = 0; j < rows; j++) triangle(v(1, 0), v(0, j+1), v(0, j));
                triangle(v(1, 0), v(1, rows), v(0, rows));
                for (let i = 1; i < cols-1; i++) {
                    triangle(v(i, 0), v(i+1, 0), v(i+1, rows));
                    triangle(v(i, 0), v(i+1, rows), v(i, rows));
                }
                for (let j = 0; j < rows; j++) triangle(v(cols-1, 0), v(cols, j), v(cols, j+1));
                triangle(v(cols-1, 0), v(cols, rows), v(cols-1, rows));
            }
        }
        first += (gx+1)*(gy+1);
    }
    box.setIndex(indices);
    box.clearGroups();
    return box;
}

export function buildRoom(scene, bulb, candle, texture) {
    let seed = 24;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const pose = new THREE.Object3D();
    function batch(geometry, material = new THREE.MeshPhongMaterial({ shininess: 28, specular: 0x251810 }), order = 0) {
        const instances = [];
        batches.push(() => {
            // The camera tours from the front (+Z). Draw overlapping cutouts
            // near first so the depth buffer rejects the layers behind them.
            if (material.alphaTest) instances.sort(([a], [b]) => b.elements[14]-a.elements[14]);
            const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
            mesh.renderOrder = order;
            instances.forEach(([matrix, color], i) => {
                mesh.setMatrixAt(i, matrix);
                mesh.setColorAt(i, new THREE.Color(color));
            });
            // Testing thousands of two-triangle sprays costs more than drawing
            // them. Start at the smallest berry mesh instead.
            const triangles = (geometry.index ?? geometry.attributes.position).count/3;
            if (triangles >= 80 && instances.length > 1) cullers.push(cullBatch(mesh));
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
    const cullers = [];
    // Static meshes, drawn once per material when the room is built.
    const fixtures = new Map();
    function fixture(mesh) {
        if (!fixtures.has(mesh.material)) fixtures.set(mesh.material, []);
        fixtures.get(mesh.material).push(mesh);
        return mesh;
    }
    const projection = new THREE.Matrix4(), frustum = new THREE.Frustum();
    function cull(camera) {
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        for (const update of cullers) update(frustum);
        return frustum;
    }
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
    // Glass baubles silvered inside: most with a mirror-bright lacquer over the
    // colour, every third a soft satin finish. The reflections take the colour.
    const ball = new THREE.SphereGeometry(.5, 24, 16);
    const glossy = batch(ball, new THREE.MeshPhysicalMaterial({
        metalness: .85, roughness: .1, clearcoat: 1, clearcoatRoughness: .04,
        envMap: reflection, envMapIntensity: 1.4,
    }));
    const satinBall = batch(ball, new THREE.MeshPhysicalMaterial({
        metalness: .7, roughness: .4, clearcoat: .35, clearcoatRoughness: .25,
        envMap: reflection, envMapIntensity: 1.1,
    }));
    // Build-time clearance only. Keep both finishes in the same occupancy list.
    const balls = [];
    const overlaps = (items, x, y, z, radius) => items.some(o => Math.abs(o.y-y) < radius+o.radius &&
        Math.hypot(o.x-x, o.y-y, o.z-z) < radius+o.radius);
    function bauble(color, x, y, z, diameter) {
        if (overlaps(balls, x,y,z, diameter/2+.003)) return;
        (balls.length%3 === 2 ? satinBall : glossy)(color, x,y,z, diameter);
        balls.push({ x,y,z, radius: diameter/2 });
    }
    // Silver for the candlesticks: well-used and softly polished, so the room's
    // reflections show dimmed and blurred rather than as a mirror.
    const silverFinish = new THREE.MeshPhysicalMaterial({
        color: 0xaab0b6, metalness: .95, roughness: .24, envMap: reflection, envMapIntensity: .75,
    });
    const sticks = new Map();
    // A candlestick `height` tall whose socket holds the candle at its top.
    function candlestick(x, y, z, height) {
        if (!sticks.has(height)) sticks.set(height, candlestickGeometry(height));
        // Each its own draw: at 9k triangles a stick, those off screen in a
        // close-up are worth culling.
        const stick = new THREE.Mesh(sticks.get(height), silverFinish);
        stick.position.set(x, y, z);
        stick.name = 'candlestick';
        scene.add(stick);
    }
    const berry = batch(new THREE.SphereGeometry(.5, 8, 6), polished);
    // Holly berries: a soft waxy sheen rather than a mirror.
    const holly = batch(new THREE.SphereGeometry(.5, 10, 8), new THREE.MeshPhongMaterial({
        shininess: 24, specular: 0x2a1614, emissive: 0x1a0203,
    }));
    const nap = texture('velvet');
    const upholstery = new THREE.MeshLambertMaterial({ map: nap });
    const seat = batch(new RoundedBoxGeometry(1,1,1,4,.24), upholstery);
    const arm = batch(new THREE.SphereGeometry(.5,24,16),upholstery);
    const studs = batch(new THREE.SphereGeometry(.5,8,6),polished);
    const cushion = batch(new RoundedBoxGeometry(1,1,1,4,.21), new THREE.MeshPhongMaterial({ map: tartan }));
    const ribbon = batch(new THREE.TorusGeometry(.38,.095,6,24), polished);
    const bowSatin = new THREE.MeshPhongMaterial({ side: THREE.DoubleSide, shininess: 42, specular: 0x3c2622 });
    const hangingBow = batch(bowGeometry(), bowSatin);
    const lidBow = batch(bowGeometry(true), bowSatin);
    // Textures painted in code rather than loaded; the scene releases them.
    const drawn = { stripes: caneStripes(), glaze: fairIsleGlaze() };
    const stripes = drawn.stripes;
    // Tinsel strands: thin metallic slivers that catch the light from any side.
    const tinsel = batch(new THREE.PlaneGeometry(), new THREE.MeshPhongMaterial({
        side: THREE.DoubleSide, shininess: 110, specular: 0xfff2d0, envMap: reflection,
        combine: THREE.MultiplyOperation, reflectivity: .35, emissive: 0x2a1c06,
    }));
    const cane = batch(caneGeometry(), new THREE.MeshPhongMaterial({
        map: stripes, shininess: 90, specular: 0x5a5a5a,
    }));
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
    // Outside the window: let the walls mask the forest, then fill in the sky.
    const winter = batch(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: spruce, alphaTest: .35 }), 3);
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
    // Painted turned wood for the nutcrackers: a flat, slightly grainy finish.
    const woodPaint = new THREE.MeshPhongMaterial({ shininess: 9, specular: 0x16120e, bumpMap: oak, bumpScale: .0025 });
    const giltPaint = new THREE.MeshPhongMaterial({ shininess: 18, specular: 0x3a2c14, bumpMap: oak, bumpScale: .002 });
    const carved = {
        paint: batch(new THREE.CylinderGeometry(.5, .5, 1, 20), woodPaint),
        lacquer: batch(new THREE.BoxGeometry(), woodPaint),
        berry: batch(new THREE.SphereGeometry(.5, 12, 8), woodPaint),
        icing: batch(new THREE.SphereGeometry(.5, 14, 10), woodPaint),
        cone: batch(new THREE.ConeGeometry(.5, 1, 12), woodPaint),
        brass: batch(new THREE.CylinderGeometry(.5, .5, 1, 20), giltPaint),
    };
    // Wrought iron for the fire tools, and charcoal in the ash.
    const ironFinish = new THREE.MeshPhongMaterial({ shininess: 30, specular: 0x3a3028 });
    const iron = batch(new THREE.CylinderGeometry(.5, .5, 1, 12), ironFinish);
    const bar = batch(new THREE.BoxGeometry(), ironFinish);
    const cinder = batch(new THREE.IcosahedronGeometry(.5, 0), new THREE.MeshLambertMaterial());
    // Homemade ornaments: salt dough, felt, yarn and painted craft sticks.
    const dough = new THREE.MeshLambertMaterial({ bumpMap: knit, bumpScale: .003 });
    const felt = new THREE.MeshLambertMaterial({ bumpMap: knit, bumpScale: .006 });
    const doughHeart = batch(heartGeometry(), dough);
    const doughStar = batch(starCutGeometry(), dough);
    const feltMan = batch(gingerbreadGeometry(), felt);
    const pompom = batch(new THREE.SphereGeometry(.5, 10, 8), felt);
    const yarn = batch(new THREE.TorusGeometry(.5, .07, 6, 18), felt);
    const homemadeScale = 1.35;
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
        // A floating shadow cuts a dark strip across the bottom of the gifts.
        const onRug = Math.abs(x) < 3.3 && Math.abs(z-3.83) < 2.12;
        shade(0, x, onRug ? .027 : .001, z, w, d, 1, 0, 0, -PI/2);
    }

    function bow(x, y, z, s) {
        hangingBow(0xb10d1d, x, y, z, s);
    }

    function greenery(x, y, z, i) {
        for (let j = 0; j < 8; j++) {
            needle(j%2 ? 0xabc68d : 0x527852, x+rand()*.17-.08, y+rand()*.16-.08,
                z+rand()*.14, .33, .38, 1, rand()*6, rand()-.5, rand()-.5);
        }
        bulb(x+rand()*.09, y+rand()*.25-.12, z+.19);
        if (i%2 === 0) bauble(i%4 ? red : gold, x, y-.07, z+.15, .065+rand()*.064);
        if (i%5 === 0) {
            for (let j = 0; j < 6; j++) holly([0x9a0c16,0xb3121d,0x7c0a12][j%3], x+rand()*.13, y+rand()*.09, z+.19, .045);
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
                holly(0xd9a94e,x,y+loop,z+.14,.042);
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
        // Shade the broad background surfaces only where the furnishings
        // haven't already filled the depth buffer.
        floor.renderOrder = 2;
        scene.add(floor);
        const plaster = texture('plaster');
        const wall = new THREE.MeshPhongMaterial({
            map: plaster, bumpMap: plaster, bumpScale: .038, color: 0xb69b77, specular: 0x090704,
        });
        masonry(wall,4.875,4,-.12,14.25,8,.22,2.4).renderOrder = 2;
        masonry(wall,-8.375,4,-.12,7.25,8,.22,2.4).renderOrder = 2;
        masonry(wall,-3.5,6,-.12,2.5,3.8,.22,2.4).renderOrder = 2;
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
        rug.renderOrder = 1;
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
        doudou(-4.55, .82, 2.3, .35);
        turned(0xbb8861, -2.91, .41, 2.16, .14, .82);
        for (const y of [.08,.8]) turned(0xb17e58, -2.91, y, 2.16, y < .1 ? .57 : 1, .1);
        for (const y of [.16,.64,.73]) turned(0xd0a279,-2.91,y,2.16,.22,.043);
        brass(gold,-2.91,.775,2.16,1.01,.012);
        doily(-2.91, .85, 2.16, .5, .96, .5);
        mug(-2.85, .85, 2.2);
        const vapor = new THREE.Mesh(new THREE.PlaneGeometry(.71,.81).translate(0,.405,0),
            new THREE.ShaderMaterial({
                vertexShader: billboardVertex, fragmentShader: steamFragment, uniforms: steam,
                transparent: true, depthWrite: false,
            }));
        vapor.position.set(-2.85,1.135,2.2);
        scene.add(vapor);
    }

    // A small iron hook set into the face of the mantel behind the
    // garland, ending in a J with a ball tip, and the stocking's cloth loop
    // hung over the bottom of the J at (x, y, z). Returned rather than added:
    // the hearth draws all the hooks at once, and all the loops.
    const hookIron = new THREE.MeshPhongMaterial({ color: 0x151314, shininess: 6, specular: 0x141414 });
    const loopCloth = new THREE.MeshLambertMaterial({ color: 0xf3ead8, bumpMap: knit, bumpScale: .003 });
    function stockingHook(x, y, z, size) {
        const rise = .0254;
        const path = new THREE.CatmullRomCurve3([
            [0, rise, 1.36-z], [0, rise, -.06], [0, rise, -.026],
            [0, .019, -.015], [0, .004, -.009], [0, 0, 0], [0, .005, .012], [0, .021, .016],
        ].map(([px, py, pz]) => new THREE.Vector3(x+px, y+py, z+pz)));
        const tube = new THREE.Mesh(new THREE.TubeGeometry(path, 32, .004, 8), hookIron);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(.007, 10, 8), hookIron);
        tip.position.copy(path.getPointAt(1));
        const hook = mergeMeshes([tube, tip]);
        tube.geometry.dispose();
        tip.geometry.dispose();
        // The loop sewn to the cuff, its top over the hook.
        const loop = new THREE.Mesh(new THREE.TorusGeometry(.032*size+.008, .0055, 6, 20), loopCloth);
        loop.position.set(x, y-.032*size-.002, z);
        loop.scale.y = 1.35;
        return { hook, loop };
    }

    // A square crocheted doily laid over a round table top, its corners
    // rolling over the edge and hanging down.
    function doily(x, top, z, radius, side, turn) {
        drawn.lace = laceDoily();
        const cloth = new THREE.PlaneGeometry(side, side, 72, 72).rotateX(-PI/2).rotateY(turn);
        const { position } = cloth.attributes;
        const bend = .016;
        for (let i = 0; i < position.count; i++) {
            const px = position.getX(i), pz = position.getZ(i), d = Math.hypot(px, pz);
            const over = d-radius;
            if (over <= 0) continue;
            // Round the edge, then fall straight with a slight outward flare.
            const a = Math.min(over/bend, PI/2), hang = Math.max(0, over-bend*PI/2);
            const reach = radius+bend*sin(a)+.12*hang*hang/(hang+.05);
            position.setXYZ(i, px/d*reach, -bend*(1-cos(a))-hang, pz/d*reach);
        }
        cloth.computeVertexNormals();
        const lace = new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({
            map: drawn.lace, alphaTest: .5, color: drawn.lace.image ? 0xffffff : 0xf4ecdc, side: THREE.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        }));
        lace.name = 'doily';
        lace.position.set(x, top+.002, z);
        scene.add(lace);
    }

    // A stoneware mug of cocoa: a Fair Isle glaze outside, cream inside, a
    // rolled lip and a looped handle; marshmallows and a candy cane in the cocoa.
    function mug(x, y, z) {
        const glaze = {
            shininess: 70, specular: 0x4a4038, envMap: reflection, combine: THREE.AddOperation, reflectivity: .06,
            side: THREE.DoubleSide,
        };
        const outside = [];
        for (let i = 0; i <= 16; i++) {
            const v = i/16;
            outside.push(new THREE.Vector2(.117+.009*v+.004*sin(PI*v), .014+.246*v));
        }
        // The wall, mapped top to bottom so the bands of the glaze stay level.
        const wall = new THREE.Mesh(new THREE.LatheGeometry(outside, 64, PI/2),
            new THREE.MeshPhongMaterial({ ...glaze, map: drawn.glaze, color: drawn.glaze.image ? 0xffffff : 0xa3111d }));
        // Foot, lip and the cream-glazed inside, in one profile.
        const rim = [
            [0,0],[.1,0],[.112,.004],[.1175,.014],[.114,.02],[.123,.256],
            [.128,.261],[.1305,.266],[.128,.271],[.122,.27],[.118,.262],[.114,.05],[.108,.034],[.09,.03],[0,.03],
        ].map(([r, h]) => new THREE.Vector2(r, h));
        const shell = new THREE.Mesh(new THREE.LatheGeometry(rim, 64, PI/2), new THREE.MeshPhongMaterial({ ...glaze, color: 0xf4e9d6 }));
        const handlePath = new THREE.CatmullRomCurve3([
            [.112,.215],[.16,.228],[.2,.2],[.212,.15],[.196,.095],[.155,.068],[.114,.07],
        ].map(([r, h]) => new THREE.Vector3(r, h, 0)));
        const handle = new THREE.Mesh(new THREE.TubeGeometry(handlePath, 40, .016, 12),
            new THREE.MeshPhongMaterial({ ...glaze, color: 0xa3111d }));
        handle.scale.z = .8;
        // Cocoa with a paler froth round the edge.
        const cocoa = new THREE.Mesh(new THREE.CircleGeometry(.116, 48).rotateX(-PI/2), new THREE.MeshPhongMaterial({
            color: 0x4a2414, shininess: 50, specular: 0x30201a,
        }));
        cocoa.position.y = .232;
        const froth = new THREE.Mesh(new THREE.RingGeometry(.098, .1165, 48).rotateX(-PI/2),
            new THREE.MeshLambertMaterial({ color: 0x9c6a48 }));
        froth.position.y = .233;
        const cup = new THREE.Group();
        cup.add(wall, shell, handle, cocoa, froth);
        cup.position.set(x, y, z);
        cup.rotation.y = -.35;
        scene.add(cup);
        const mallow = batch(new RoundedBoxGeometry(1, 1, 1, 3, .22), new THREE.MeshLambertMaterial());
        for (const [dx, dz, turn] of [[-.035,.03,.4],[.03,.045,1.1],[.045,-.02,.2],[-.01,-.045,.8]]) {
            mallow(0xfff6ea, x+dx, y+.238, z+dz, .036, .03, .036, .12, turn, .1);
        }
        cane(0xffffff, x-.104, y+.282, z-.045, .19, .19, .19, 0, -.25);
    }

    // A child's polar bear peluche, slumped against the chair's left arm in an
    // oversized Santa hat. It is one soft cloth body, its limbs stuffed into
    // it, in woven cotton; black bead eyes and nose.
    function doudou(x, y, z, turn) {
        drawn.cotton = cottonWeave();
        const plush = new THREE.MeshLambertMaterial({ color: 0xfdfcf8, emissive: 0x1c1e22, map: drawn.cotton });
        // The body is blended, with no seams to unwrap the cloth along, so the
        // weave is projected onto it from three sides and blended by the normal.
        plush.onBeforeCompile = shader => {
            shader.vertexShader = 'varying vec3 vClothPos;\nvarying vec3 vClothNormal;\n'+shader.vertexShader.replace(
                '#include <begin_vertex>', '#include <begin_vertex>\nvClothPos = position;\nvClothNormal = normal;');
            shader.fragmentShader = 'varying vec3 vClothPos;\nvarying vec3 vClothNormal;\n'+shader.fragmentShader.replace(
                '#include <map_fragment>', `
                vec3 clothBlend = pow(abs(normalize(vClothNormal)), vec3(4.));
                clothBlend /= clothBlend.x+clothBlend.y+clothBlend.z;
                vec3 clothAt = vClothPos*30.;
                diffuseColor *= texture2D(map, clothAt.yz)*clothBlend.x+texture2D(map, clothAt.xz)*clothBlend.y+
                    texture2D(map, clothAt.xy)*clothBlend.z;`);
        };
        plush.customProgramCacheKey = () => 'cloth-triplanar';
        const felt = new THREE.MeshLambertMaterial({ color: 0xb8121e, bumpMap: knit, bumpScale: .004, side: THREE.DoubleSide });
        const bead = new THREE.MeshPhongMaterial({ color: 0x111012, shininess: 70, specular: 0x666666 });
        const bear = new THREE.Group();
        const { parts, head } = polarBear;
        bear.add(new THREE.Mesh(softGeometry(parts, [-.17, -.02, -.1], [.15, .33, .22], .005), plush));
        const ball = new THREE.SphereGeometry(1, 16, 12);
        const beads = [];
        const stud = (at, size) => {
            const mesh = new THREE.Mesh(ball, bead);
            mesh.position.set(...at);
            mesh.scale.set(size, size, size*.7);
            beads.push(mesh);
        };
        for (const side of [-1, 1]) stud(softSurface(parts, [head[0]+side*.024, head[1]+.014, .3], [0, 0, -1]), .0085);
        stud(softSurface(parts, [-.043, .212, .3], [0, 0, -1]), .013);
        // Eyes and nose in one draw. (The plush can't join them: its weave is
        // projected from each part's own coordinates.)
        bear.add(mergeMeshes(beads));
        // A low felt cap folding to one side, with the bobble by his ear.
        const crown = softSurface(parts, [head[0], .45, head[2]], [0, -1, 0]);
        const path = new THREE.CatmullRomCurve3([
            [0, 0, 0], [0, .036, 0], [.014, .071, 0], [.046, .095, 0], [.086, .094, 0], [.12, .063, 0], [.133, .024, 0],
        ].map(p => new THREE.Vector3(...p)));
        const cone = new THREE.TubeGeometry(path, 48, 1, 24);
        const { position } = cone.attributes, centre = new THREE.Vector3(), point = new THREE.Vector3();
        for (let i = 0; i <= 48; i++) {
            const t = i/48;
            path.getPointAt(t, centre);
            const radius = .062*(1-t)**.9+.01*t;
            for (let j = 0; j <= 24; j++) {
                const index = i*25+j;
                point.fromBufferAttribute(position, index).sub(centre).multiplyScalar(radius).add(centre);
                position.setXYZ(index, point.x, point.y, point.z);
            }
        }
        cone.computeVertexNormals();
        const hat = new THREE.Group();
        const brim = new THREE.Mesh(new THREE.TorusGeometry(.066, .016, 14, 40), plush);
        brim.rotation.x = PI/2;
        const bobble = new THREE.Mesh(ball, plush);
        bobble.scale.setScalar(.027);
        bobble.position.copy(path.getPointAt(1)).add(new THREE.Vector3(.004, -.021, 0));
        hat.add(new THREE.Mesh(cone, felt), brim, bobble);
        hat.position.set(crown[0]+.004, crown[1]-.026, crown[2]-.006);
        hat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-.42, 1, -.08).normalize())
            // Flopping forward over his left cheek, clear of the chair's arm and the cushion.
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -.65));
        bear.add(hat);
        bear.name = 'doudou';
        bear.position.set(x, y, z);
        bear.rotation.y = turn;
        scene.add(bear);
    }

    function windowView() {
        const sky = new THREE.Mesh(new THREE.PlaneGeometry(30,18),
            new THREE.MeshBasicMaterial({ map: texture('dusk') }));
        sky.position.set(-3.5,4,-9);
        sky.renderOrder = 4;
        scene.add(sky);
        const moon = new THREE.Mesh(new THREE.PlaneGeometry(3.08,3.08), new THREE.ShaderMaterial({
            vertexShader: billboardVertex, fragmentShader: moonFragment,
            uniforms: { lunarMap: { value: texture('moon') } },
            transparent: true, depthWrite: false,
        }));
        moon.renderOrder = -1;
        moon.position.set(-5.46,4.48,-5.8);
        scene.add(moon);
        drawn.sleigh = sleighSilhouette();
        const sleigh = new THREE.Mesh(new THREE.PlaneGeometry(2.6,.65), new THREE.MeshBasicMaterial({
            map: drawn.sleigh, transparent: true, depthWrite: false,
        }));
        sleigh.visible = false;
        sleigh.renderOrder = -.9; // in front of the moon, behind the snow and frost
        scene.add(sleigh);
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
        return sleigh;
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

    // Preserve the scale of the masonry as it wraps the jambs and lintel. Rough
    // masonry (laid stone) has its edges worn round and chipped unevenly,
    // `rough` metres deep at most, instead of meeting in a clean right angle.
    function masonry(material, x, y, z, w, h, d, tile, rough = 0) {
        const step = .07;
        const geometry = rough ?
            new THREE.BoxGeometry(w,h,d,Math.ceil(w/step),Math.ceil(h/step),Math.ceil(d/step)) :
            new THREE.BoxGeometry(w,h,d);
        const { position, normal, uv } = geometry.attributes;
        for (let i = 0; i < uv.count; i++) {
            const u = normal.getX(i) ? position.getZ(i)+z : position.getX(i)+x;
            const v = normal.getY(i) ? position.getZ(i)+z : position.getY(i)+y;
            uv.setXY(i, u/tile, v/tile);
        }
        if (rough) {
            const half = [w/2,h/2,d/2], p = [0,0,0], off = [0,0,0];
            const moved = new Uint8Array(position.count);
            for (let i = 0; i < position.count; i++) {
                p[0] = position.getX(i);
                p[1] = position.getY(i);
                p[2] = position.getZ(i);
                for (let k = 0; k < 3; k++) {
                    const inner = Math.max(-half[k]+rough, Math.min(half[k]-rough, p[k]));
                    off[k] = p[k]-inner;
                    p[k] = inner;
                }
                const length = Math.hypot(...off);
                if (length < 1e-9) continue;
                // How far into the band along an edge (the second largest offset).
                const sorted = off.map(Math.abs).sort((a, b) => b-a);
                const edge = THREE.MathUtils.smoothstep(sorted[1], 0, rough);
                moved[i] = sorted[1] > 0;
                // Chips vary along the edge at about the size of the stones.
                const wx = p[0]+x, wy = p[1]+y, wz = p[2]+z;
                const chip = .5+.25*sin(wx*7.3+wy*3.1+wz*5.7)+.25*sin(wy*9.7-wz*5.3+wx*2.1);
                const reach = rough*(1-edge*(.25+.6*chip));
                position.setXYZ(i, p[0]+off[0]/length*reach, p[1]+off[1]/length*reach, p[2]+off[2]/length*reach);
                normal.setXYZ(i, off[0]/length, off[1]/length, off[2]/length);
            }
            joinFlatCells(geometry, moved);
        }
        const mesh = new THREE.Mesh(geometry,material);
        mesh.position.set(x,y,z);
        // Drawn with the rest of its finish, once the room is built.
        return fixture(mesh);
    }

    function hearth() {
        shadow(0, .87, 5.8, 2.5);
        const stone = new THREE.MeshPhongMaterial({
            map: texture('fieldstone'), normalMap: texture('fieldstone-normal', true),
            normalScale: new THREE.Vector2(1.3,1.3), specular: 0x17130d,
        });
        const brick = texture('brick');
        const lining = new THREE.MeshPhongMaterial({ map: brick, bumpMap: brick, bumpScale: .055, color: 0xa57b63 });
        masonry(stone,0,5,.3,3.54,5.6,.64,3.75,.07);
        masonry(stone,0,1.97,.55,3.64,.42,1.1,3.75,.06);
        masonry(stone,0,.115,.85,3.99,.23,1.7,2.4,.06);
        masonry(lining,0,1,.28,2,1.8,.14,1.65);
        // Soft contact under the boughs, leaving the center open to firelight.
        for (let i = 0; i < 16; i++) {
            const a = i*PI/8;
            shade(0,.65*cos(a),3.53+.65*sin(a),.63,.57,.72,1,a);
        }
        shade(0, 0, 2.11, 1.109, 5.2,.92,1);
        // A stained oak surround round the opening, with a bead along its inner edge.
        timber(0x6a3b25,0,1.73,1.11,2.07,.15,.14,0,.02);
        timber(0x8a5232,0,1.648,1.17,1.76,.024,.03,0,.011);
        for (const side of [-1,1]) {
            masonry(stone,side*1.38,.99,.55,.88,1.54,1.1,3.75,.07);
            masonry(lining,side*.93,1,.65,.05,1.53,.84,1.65);
            timber(0x6a3b25,side*.942,.96,1.11,.14,1.48,.14,0,.02);
            timber(0x8a5232,side*.868,.94,1.17,.024,1.42,.03,0,.011);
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
        // Red thread on the green stockings, green on the red ones; the
        // little one in the middle is the cat's.
        const family = [
            ['Aeon', '#a3121e', -1.43, 1], ['Cosmo', '#1d5a36', -.91, 1], ['Maman', '#a3121e', 1, 1],
            ['Papa', '#1d5a36', 1.52, 1], ['Juice Juice', '#a3121e', .03, .58],
        ];
        drawn.names = embroideredNames(family.map(([name, thread]) => [name, thread]));
        const embroidery = new THREE.MeshLambertMaterial({
            map: drawn.names, alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -1,
        });
        const hooks = [], loops = [], labels = [];
        // Leave room for the depth of the rolled cuffs, even when turned.
        const stockingZ = 1.79;
        for (const [i,[, , x, size]] of family.entries()) {
            const y = size < 1 ? 2.14 : 2.11-.09*(i%2);
            // Sew the full-size loops near the cuff edge, between the garland balls.
            const loopX = x+(size < 1 ? .11 : .15)*size;
            const { hook, loop } = stockingHook(loopX, y+.062*size, stockingZ-.01, size);
            hooks.push(hook);
            loops.push(loop);
            const roll = size < 1 ? .1 : .08+rand()*.19, yaw = size < 1 ? .05 : i%2 ? -.15 : .24;
            socks[i%2](0xffffff,x,y,stockingZ,.94*size,size,size,roll,yaw);
            const label = new THREE.Mesh(stockingGeometry(i,family.length),embroidery);
            label.position.set(x,y,stockingZ);
            label.scale.set(.94*size,size,size);
            label.rotation.set(0,yaw,roll,'YXZ');
            labels.push(label);
        }
        // Each set drawn at once; a group per stocking, in the family's order.
        for (const [name, meshes] of [['stocking-hooks', hooks], ['stocking-loops', loops], ['stocking-names', labels]]) {
            const merged = mergeMeshes(meshes, { groups: true });
            merged.name = name;
            scene.add(merged);
            meshes.forEach(mesh => mesh.geometry.dispose());
        }
        for (let i = 0; i < 60; i++) {
            const a = i*PI/30;
            greenery(.65*cos(a), 3.57+.65*sin(a), .73, i);
        }
        bow(0, 2.96, 1, .67);
        for (const side of [-1,1]) {
            for (let i = 0; i < 3; i++) {
                const x = side*(1.11+i*.27), h = [.31,.59,.22][i];
                candlestick(x,2.375,1,.065+h);
                wax(i === 1 ? red : cream,x,2.64+h,1,.097,.4);
                tube(dark,x,2.86+h,1,.009,.048);
                candle(x,2.865+h,1);
            }
        }
        // A nutcracker inside each set of candles: a king on the left, a soldier on the right.
        nutcracker(-.84, 2.375, 1.02, 0x1d5a36, 0xf3ead8, 0x151112, .22, 'king', 0x6a1020, 1.25);
        nutcracker(.84, 2.375, 1.02, 0xf1ead8, 0x22408a, 0x151112, -.22, 'soldier', 0x22408a, 1.25);
        for (const side of [-1,1]) {
            log(0x795952, 0, .472, 1.02+side*.134, .201, 1.48, .21, PI/2+side*.074, side*.074);
            box(0x20151a, side*.59, .37, 1.436, .046, .34, .051);
            oval(0x312123, side*.59, .55, 1.436, .088);
        }
        log(0x8e6354, .04,.657,.956,.217,1.24,.23,1.49,.053);
        box(0x20151a, 0, .325, 1.436, 1.36, .05, .051);
        ashBed(0, .23, .95);
        // Half way between the oak surround's outer edge and the stone pier's.
        fireTools(-1.42, .23, 1.42);
    }

    // A low bed of ash under the logs, with charcoal and a few dull embers in it.
    function ashBed(x, y, z) {
        const bed = new THREE.SphereGeometry(1, 48, 10, 0, 2*PI, 0, PI/2);
        const { position } = bed.attributes;
        const colors = [], shade = new THREE.Color();
        for (let i = 0; i < position.count; i++) {
            const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
            const lumps = .5+.25*sin(px*17+pz*9)+.25*sin(pz*23-px*11);
            // Feathered out to nothing at the rim rather than a hard oval.
            position.setY(i, py*py*py*(.6+.6*lumps));
            shade.setHex(0x141110).lerp(new THREE.Color(0x45403c), lumps*lumps*py);
            colors.push(shade.r, shade.g, shade.b);
        }
        bed.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        bed.computeVertexNormals();
        const ash = new THREE.Mesh(bed, new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xbbbbbb }));
        ash.name = 'ash';
        ash.scale.set(.86, .055, .42);
        ash.position.set(x, y, z);
        scene.add(ash);
        for (let i = 0; i < 100; i++) {
            const px = x+(rand()-.5)*1.4, pz = z+(rand()-.5)*.62, size = .025+rand()*.04, turn = rand()*6;
            // On the surface of the bed.
            const q = Math.max(0, 1-((px-x)/.86)**2-((pz-z)/.42)**2);
            const top = y+.055*q**1.5*.9+size*.15;
            if (i%9 === 0 && Math.abs(px-x) < .6) {
                shine(0x7a1e08, px, top, pz, size*.6, size*.3, size*.5, 0, turn);
            } else {
                cinder(i%3 ? 0x1e1a19 : 0x4c4644, px, top, pz, size, size*.55, size*.8, 0, turn);
            }
        }
    }

    // A wrought iron companion set: poker, shovel, brush and tongs hanging
    // from a stand with brass handles.
    function fireTools(x, y, z) {
        const black = 0x1c1918;
        iron(black, x, y+.012, z, .25, .024, .25);
        iron(black, x, y+.032, z, .1, .02, .1);
        iron(black, x, y+.47, z, .022, .9, .022);
        studs(gold, x, y+.93, z, .05);
        for (let k = 0; k < 4; k++) {
            const a = k*PI/2+.5, ax = x+.08*sin(a), az = z+.08*cos(a);
            bar(black, x+.04*sin(a), y+.86, z+.04*cos(a), .08, .012, .012, 0, a-PI/2);
            ribbon(gold, ax, y+.92, az, .05, .05, .06, 0, a);
            studs(gold, ax, y+.89, az, .03, .045, .03);
            iron(black, ax, y+.5, az, .012, .74, .012);
            const out = [sin(a), cos(a)];
            if (k === 0) {
                // Poker: a point and a side hook.
                iron(black, ax, y+.115, az, .008, .05, .008);
                bar(black, ax+out[0]*.02, y+.17, az+out[1]*.02, .045, .008, .008, .7, a-PI/2);
            } else if (k === 1) {
                bar(black, ax+out[0]*.006, y+.09, az+out[1]*.006, .1, .12, .008, 0, a);
                bar(black, ax, y+.15, az, .1, .012, .03, 0, a);
            } else if (k === 2) {
                iron(black, ax, y+.15, az, .03, .03, .03);
                tube(0x3a2a1e, ax, y+.09, az, .06, .1, .06);
            } else {
                for (const side of [-1,1]) {
                    iron(black, ax+side*.012*out[1], y+.3, az-side*.012*out[0], .009, .44, .009, side*.04, a);
                    bar(black, ax+side*.022*out[1], y+.075, az-side*.022*out[0], .04, .012, .03, 0, a);
                }
            }
        }
    }

    function tree() {
        const { x, z, boughs } = CHRISTMAS.tree;
        // The tree draws its own random numbers, so reshaping it leaves the rest of the room as it was.
        const rest = seed;
        seed = 97;
        shadow(x, z, 4.7, 4.7);
        // The trunk in bark, flaring a little where it stands in the holder.
        const stem = [];
        for (let i = 0; i <= 12; i++) {
            const h = 1.25*i/12;
            stem.push(new THREE.Vector2(.15+.05*Math.exp(-h*14)+.012*sin(h*9), h));
        }
        const trunk = new THREE.LatheGeometry(stem, 28);
        const { uv } = trunk.attributes;
        // Bark at its own scale: twice round, the grain running up the trunk.
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i)*2, uv.getY(i)*1.6);
        const trunkMesh = new THREE.Mesh(trunk, new THREE.MeshPhongMaterial({
            map: bark, bumpMap: bark, bumpScale: .05, color: 0x9a7a64, shininess: 6, specular: 0x140e0a,
        }));
        trunkMesh.name = 'trunk';
        trunkMesh.position.set(x, 0, z);
        scene.add(trunkMesh);
        tube(red, x, .045, z, 1.8, .05);
        cone(0x091e11, x, 2.52, z, 2.29, 3.62);
        const { globe } = CHRISTMAS;
        const clear = (px, py, pz, gap) => Math.hypot(px-globe.x, py-globe.y, pz-globe.z) > gap;
        // The outer surface of the boughs at a height.
        const outer = py => 1.42-(py-.8)/.16*.061;
        // Tinsel draped in swags round the tree, two and a half turns from near
        // the top to the lower boughs, sagging between the points it rests on.
        const drape = [];
        for (let i = 0; i <= 2400; i++) {
            const f = i/2400, a = .4+f*2.5*2*PI;
            const swag = (a/.75)%1;
            const py = 3.55-2.35*f-.085*sin(PI*swag);
            const radius = outer(py)+.03+.035*sin(PI*swag);
            drape.push(new THREE.Vector3(x+radius*sin(a), py, z+radius*cos(a)));
        }
        const nearDrape = (px, py, pz, gap) => drape.some(p => Math.abs(p.y-py) < gap && Math.hypot(p.x-px, p.y-py, p.z-pz) < gap);

        // Ornaments first, so the boughs can make room for them. The lights
        // are hung once the boughs are placed, each on the nearest one.
        const ornaments = [], lights = [], twigs = new Map();
        const near = (...args) => overlaps(ornaments, ...args);
        const cellOf = (px, py, pz) => `${Math.floor(px/.15)},${Math.floor(py/.15)},${Math.floor(pz/.15)}`;
        for (let level = 0; level < 21; level++) {
            const y = .8+level*.16, r = 1.42-level*.061;
            for (let i = 0; i < 42*r; i++) {
                const a = i*PI/(21*r)+level+rand()*.13, radius = r*(.94+rand()*.14)+.04;
                const px = x+radius*sin(a), pz = z+radius*cos(a);
                const py = y+rand()*.21+.063*sin(4*a+level);
                if (i%6 === 0) {
                    const diameter = .09+rand()*.119;
                    if (!clear(px, py, pz, globe.radius+.14) || nearDrape(px, py, pz, diameter/2+.05)) continue;
                    // Slide along the bough if either the ball or its cap would collide.
                    for (const shift of [0,.14,-.14,.28,-.28]) {
                        const angle = a+shift/radius;
                        const bx = x+radius*sin(angle), bz = z+radius*cos(angle);
                        const capY = py+diameter*.5+.006;
                        if (near(bx,py,bz,diameter*.5+.008) || near(bx,capY,bz,.026)) continue;
                        if (shift && (!clear(bx,py,bz,globe.radius+.14) || nearDrape(bx,py,bz,diameter/2+.05))) continue;
                        bauble([red,gold,cream,0xa51116][(i+level)%4], bx,py,bz, diameter);
                        brass(gold, bx,py+diameter*.5,bz, .04,.035);
                        ornaments.push({ x: bx, y: py, z: bz, radius: diameter*.5+.008, bauble: true },
                            { x: bx, y: capY, z: bz, radius: .026 });
                        break;
                    }
                } else if (clear(px, py, pz, globe.radius+.1)) {
                    lights.push([px, py, pz]);
                }
            }
        }
        // A homemade ornament hanging by a yarn loop from (ax, py, az), facing out at angle a.
    function homemade(kind, a, ax, py, az, i) {
        const right = [cos(a), -sin(a)], out = [sin(a), cos(a)];
        // Chunky, as children's ornaments are.
        const k = homemadeScale;
        const at = (dx, dy, dz = 0) => [ax+k*(right[0]*dx+out[0]*dz), py+k*dy, az+k*(right[1]*dx+out[1]*dz)];
        const sized = part => (color, px, qy, pz, w, h = w, d = w, ...turn) => part(color, px, qy, pz, w*k, h*k, d*k, ...turn);
        const K = Object.fromEntries(Object.entries({
            doughHeart, doughStar, feltMan, pompom, yarn, lacquer: carved.lacquer,
        }).map(([name, part]) => [name, sized(part)]));
        const tilt = (rand()-.5)*.25;
        const paints = [0xd81e2c, 0x2a5bd7, 0x2e8b3a, 0xf2c21b, 0x8e44ad, 0xe67e22];
        K.yarn([0xc0121e, 0x2e8b3a, 0xf2f2f2][i%3], ...at(0, .005, 0), .03, .042, .03, 0, a);
        const c = at(0, -.09);
        const spot = (color, dx, dy, size) => K.pompom(color, ...at(dx*cos(tilt)-dy*sin(tilt), -.09+dx*sin(tilt)+dy*cos(tilt), .012), size);
        if (kind === 'heart') {
            K.doughHeart(0xc8202a, ...c, .15, .15, .15, tilt, a);
            for (const [dx, dy] of [[-.03,.03],[.035,.025],[0,-.01],[-.02,-.04],[.025,-.03],[.045,.005]]) spot(0xfff8e8, dx, dy, .01);
        } else if (kind === 'star') {
            K.doughStar(i%2 ? 0xf2c21b : 0x3a7bd5, ...c, .16, .16, .16, tilt, a);
            for (const [dx, dy] of [[0,.04],[-.035,.01],[.03,.012],[-.02,-.03],[.022,-.028]]) spot(0xffffff, dx, dy, .009);
        } else if (kind === 'gingerbread') {
            K.feltMan(0x9a5a2a, ...c, .17, .17, .12, tilt, a);
            for (const dx of [-.014, .014]) spot(0x161212, dx, .05, .011);
            for (const dy of [.0, -.022, -.044]) spot(0xffffff, 0, dy, .012);
            spot(0xc0121e, 0, .028, .016);
        } else if (kind === 'snowflake') {
            for (let k = 0; k < 3; k++) K.lacquer(paints[(i+k)%6], ...at(0, -.09, .003*k), .17, .018, .004, tilt+k*PI/3, a);
            for (let k = 0; k < 6; k++) spot(paints[(i+k+2)%6], .08*cos(tilt*0+k*PI/3), .08*sin(k*PI/3), .016);
            spot(0xffffff, 0, 0, .02);
        } else if (kind === 'pentagram') {
            const tip = k => [.08*cos(PI/2+k*2*PI/5), .08*sin(PI/2+k*2*PI/5)];
            for (let k = 0; k < 5; k++) {
                const [x0, y0] = tip(k), [x1, y1] = tip(k+2);
                const angle = Math.atan2(y1-y0, x1-x0);
                K.lacquer(0x2e8b3a, ...at((x0+x1)/2, -.09+(y0+y1)/2, .003*(k%2)), Math.hypot(x1-x0, y1-y0)+.02, .016, .004, angle, a);
            }
            for (let k = 0; k < 5; k++) spot(0xf2c21b, ...tip(k), .014);
        } else {
            // A craft-stick frame round a drawing.
            const art = i < 3 ? ['aeonArt', 'Aeon', 'tree'] : ['cosmoArt', 'Cosmo', 'family'];
            drawn[art[0]] = crayonDrawing(art[1], art[2], i+1);
            const picture = new THREE.Mesh(new THREE.PlaneGeometry(.1, .1), new THREE.MeshLambertMaterial({
                map: drawn[art[0]], color: drawn[art[0]].image ? 0xffffff : 0xf6f1e4,
            }));
            picture.position.set(...at(0, -.09, -.002));
            picture.rotation.set(0, a, tilt, 'YXZ');
            picture.scale.setScalar(k);
            scene.add(picture);
            const stick = i%2 ? 0xd81e2c : 0x2a5bd7;
            for (const side of [-1, 1]) {
                K.lacquer(stick, ...at(side*.056*cos(tilt), -.09+side*.056*sin(tilt), .002), .018, .14, .004, tilt, a);
                K.lacquer(stick, ...at(-side*.056*sin(tilt), -.09+side*.056*cos(tilt), .006), .14, .018, .004, tilt, a);
            }
        }
    }

    // A few candy canes hooked over the outer boughs, mostly on the side facing the room.
        [3, 9, 14, 6, 17, 11, 4, 8, 13, 5, 16].forEach((level, i) => {
            const a = -1.7+3.4*i/10+(rand()-.5)*.3;
            const r = 1.42-level*.061, radius = r*.97+.07;
            const cy = .92+level*.16+rand()*.06, roll = (rand()-.5)*.3;
            for (const shift of [0,.09,-.09,.18,-.18,.27,-.27]) {
                const angle = a+shift/radius;
                const cx = x+radius*sin(angle), cz = z+radius*cos(angle);
                if (!clear(cx,cy,cz,globe.radius+.3) || nearDrape(cx,cy-.12,cz,.14)) continue;
                const parts = caneBounds(cx,cy,cz,.22,roll,angle);
                if (parts.some(p => near(p.x,p.y,p.z,p.radius))) continue;
                cane(0xffffff, cx,cy,cz, .22,.22,.22, roll,angle);
                ornaments.push(...parts);
                break;
            }
        });
        // Ornaments the children made at school, hung low at the front where they could reach.
        [
            ['snowflake', -.95, 1.15], ['frame', -.35, 1.42], ['heart', .4, 1.18], ['gingerbread', .95, 1.5],
            ['star', -.7, 1.85], ['frame', .2, 1.8], ['pentagram', .75, 2.05], ['heart', -1.2, 1.6],
            ['star', 1.25, 1.12],
        ].forEach(([kind, a, py], i) => {
            for (let tries = 0; tries < 8; tries++, a += .09*(i%2 ? 1 : -1)) {
                const radius = outer(py)+.03, ax = x+radius*sin(a), az = z+radius*cos(a);
                const cx = ax, cy = py-.09*homemadeScale, cz = az, reach = .1*homemadeScale;
                if (!clear(cx, cy, cz, globe.radius+.22) || near(cx, cy, cz, reach) || nearDrape(cx, cy, cz, reach+.02)) continue;
                homemade(kind, a, ax, py, az, i);
                ornaments.push({ x: cx, y: cy, z: cz, radius: reach }, { x: ax, y: py, z: az, radius: .04 });
                return;
            }
        });
        const globeRoom = { ...globe, radius: globe.radius+.03 };
        ornaments.push(globeRoom);

        const rotation = new THREE.Matrix4(), turn = new THREE.Euler();
        // Whether a spray, a quad centred at p, would cut through an ornament.
        function cuts(px, py, pz, e, w, h, except) {
            return ornaments.some(o => {
                if (o === except) return false;
                const dx = o.x-px, dy = o.y-py, dz = o.z-pz;
                if (Math.abs(dy) > h+o.radius) return false;
                const lx = e[0]*dx+e[1]*dy+e[2]*dz, ly = e[4]*dx+e[5]*dy+e[6]*dz, lz = e[8]*dx+e[9]*dy+e[10]*dz;
                // The needles thin out toward the corners of their texture.
                const ox = Math.max(0, Math.abs(lx)-w*.42), oy = Math.max(0, Math.abs(ly)-h*.42);
                return ox*ox+oy*oy+lz*lz < o.radius*o.radius;
            });
        }
        // Lift a spray whose lowest corner would dip into the presents, and draw
        // one that would cut through an ornament back toward the trunk.
        function spray(color, radius, a, y, s, roll, pitch) {
            const e = rotation.makeRotationFromEuler(turn.set(pitch, a, roll, 'YXZ')).elements;
            const py = Math.max(y, boughs+Math.abs(e[1])*s*.415+Math.abs(e[5])*s*.5);
            // Small steps, so it stays as close to the ornament as it can.
            for (let tries = 0; tries < 10; tries++, radius -= .035) {
                const px = x+radius*sin(a), pz = z+radius*cos(a);
                if (radius < .15) return;
                if (cuts(px, py, pz, e, s*.83, s)) continue;
                needle(color, px, py, pz, s*.83, s, 1, roll, a, pitch);
                const key = cellOf(px, py, pz);
                if (!twigs.has(key)) twigs.set(key, []);
                twigs.get(key).push([px, py, pz, radius]);
                return;
            }
        }
        // Boughs seen from underneath, over the presents: tucked up under the
        // lowest tier and within its spread, so none sticks out on its own.
        for (let i = 0; i < 90; i++) {
            const s = .32+rand()*.18;
            spray([0x4f7444,0x5f8650][i%2], .2+.85*Math.sqrt(rand()), i*2.4, .66+rand()*.06, s,
                rand()*6, -PI/2+(rand()-.5)*.6);
        }
        for (let level = 0; level < 21; level++) {
            const y = .8+level*.16, r = 1.42-level*.061;
            // The bottom tiers are fuller, so the presents read as tucked under boughs.
            for (let i = 0; i < (94*r+12)*(level < 3 ? 1.5 : 1); i++) {
                const a = i*2.4+level, radius = r*(.62+rand()*.4);
                const s = .22+rand()*.19+r*.23;
                spray([0x689457,0xb7bf89,0x67855b][i%3], radius, a, y+rand()*.21, s,
                    (rand()-.5)*3.9, rand()*1.5-.25);
            }
        }
        // Each light on the outermost twig near where it was meant to go,
        // a little proud of it so it shows: never out in the air past the boughs.
        for (const [px, py, pz] of lights) {
            let best = null, score = Infinity;
            const [i, j, k] = cellOf(px, py, pz).split(',').map(Number);
            for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
                for (const twig of twigs.get(`${i+di},${j+dj},${k+dk}`) ?? []) {
                    if (twig.lit) continue;
                    // Near the intended spot, and favouring the outer twigs.
                    const d = Math.hypot(twig[0]-px, twig[1]-py, twig[2]-pz)-.35*twig[3];
                    if (d < score) {
                        score = d;
                        best = twig;
                    }
                }
            }
            if (!best) continue;
            best.lit = true;
            const a = Math.atan2(best[0]-x, best[2]-z), proud = .05;
            bulb(best[0]+proud*sin(a), best[1]+.02, best[2]+proud*cos(a));
        }
        // Boughs cradling an ornament from behind, each facing it so none
        // touches it, so it sits in the green rather than in a gap.
        const toward = new THREE.Quaternion(), spin = new THREE.Quaternion(), facing = new THREE.Euler();
        const away = new THREE.Vector3(), normal = new THREE.Vector3(0, 0, 1);
        function cradle(o, away, s, gap, color) {
            toward.setFromUnitVectors(normal, away.clone().negate());
            toward.multiply(spin.setFromAxisAngle(normal, rand()*2*PI));
            facing.setFromQuaternion(toward, 'YXZ');
            const at = away.clone().multiplyScalar(gap).add(o);
            const e = rotation.makeRotationFromEuler(facing).elements;
            if (cuts(at.x, at.y, at.z, e, s*.83, s, o)) return;
            needle(color, at.x, at.y, at.z, s*.83, s, 1, facing.z, facing.y, facing.x);
        }
        // A backing of boughs on the tree's dark core behind the snow globe, so
        // looking in at it shows green all round rather than the inside of the tree.
        const toGlobe = Math.atan2(globe.x-x, globe.z-z);
        for (let i = 0; i < 70; i++) {
            const py = globe.y-.38+rand()*.66, a = toGlobe+(rand()-.5)*1.1;
            const core = 1.145*(4.33-py)/3.62;
            spray([0x5f8650,0x689457,0x4f7444][i%3], core+.03+rand()*.12, a, py, .26+rand()*.14,
                (rand()-.5)*3, rand()*.6-.3);
        }
        // The snow globe's nest, over its back and round its sides.
        for (let i = 0; i < 34; i++) {
            const u = rand(), phi = 2*PI*rand();
            away.set(Math.sqrt(1-u*u)*cos(phi), Math.sqrt(1-u*u)*sin(phi), -u*.9+.12).normalize();
            cradle(globeRoom, away, .24+rand()*.16, globe.radius+.035, [0x689457,0x5f8650,0x67855b][i%3]);
        }
        // Each bauble: sprays behind it toward the trunk and above, by its cap.
        for (const o of ornaments.filter(o => o.bauble)) {
            const a = Math.atan2(o.x-x, o.z-z);
            for (let k = 0; k < 4; k++) {
                const across = (rand()-.5)*1.6, rise = k === 3 ? .9 : rand()*.7-.25;
                away.set(-sin(a)+across*cos(a), rise, -cos(a)-across*sin(a)).normalize();
                cradle(o, away, .2+rand()*.12, o.radius+.006, [0x689457,0xb7bf89,0x67855b][k%3]);
            }
        }
        // The tinsel: a rope of fine metallic strands radiating from its core,
        // each twisted a different way so they catch the light by turns.
        const along = new THREE.Vector3(), side = new THREE.Vector3(), strand = new THREE.Vector3();
        const up = new THREE.Vector3(0, 1, 0), twist = new THREE.Quaternion(), lie = new THREE.Euler();
        for (let i = 1; i < drape.length-1; i++) {
            const p = drape[i];
            if (!clear(p.x, p.y, p.z, globe.radius+.06)) continue;
            along.subVectors(drape[i+1], drape[i-1]).normalize();
            side.crossVectors(along, up).normalize();
            for (let k = 0; k < 4; k++) {
                const length = .035+rand()*.025;
                strand.copy(side).applyAxisAngle(along, rand()*2*PI);
                toward.setFromUnitVectors(up, strand).premultiply(twist.setFromAxisAngle(strand, rand()*PI));
                lie.setFromQuaternion(toward, 'YXZ');
                tinsel([0xf2d48c,0xe6c070,0xfff0c8,0xd9b060][(i+k)%4], p.x+strand.x*length*.5,
                    p.y+strand.y*length*.5, p.z+strand.z*length*.5, .0045, length, 1, lie.z, lie.y, lie.x);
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
            // Small boxes get a smaller bow.
            const k = lidBowScale*Math.min(1, Math.max(.5, w/.36));
            lidBow(trim === gold ? 0xe8b866 : 0xb10d1d, px, h+(round ? .04 : .03), pz, k, k, k, 0, yaw);
        });
        seed = rest;
    }
    // Cover the hook and shaft of caneGeometry in local coordinates, then
    // apply the same roll and yaw as the instance (including the tilted tip).
    function caneBounds(x,y,z,scale,roll,yaw) {
        const parts = [];
        function cover(dx,dy,r) {
            const across = scale*(dx*cos(roll)-dy*sin(roll));
            parts.push({
                x: x+across*cos(yaw), y: y+scale*(dx*sin(roll)+dy*cos(roll)),
                z: z-across*sin(yaw), radius: r*scale,
            });
        }
        cover(0,-.2,.3);
        for (let i = 0; i < 5; i++) cover(.2,-.3-i*.2,.13);
        return parts;
    }

    // Candy canes tucked into the wreath and hung from the garlands, sparingly.
    function candyCanes() {
        function hang(x,y,z,size,roll) {
            // Pull a hook forward just enough to clear the existing garland.
            const parts = caneBounds(x,y,z,size,roll,0);
            while (parts.some(p => overlaps(balls,p.x,p.y,z,p.radius))) z += .01;
            cane(0xffffff, x,y,z, size,size,size, roll);
        }
        // Along the wreath, each hook leading round the ring.
        for (const angle of [.42, 2.72, 1.57]) {
            hang(.65*cos(angle+.16), 3.57+.65*sin(angle+.16), .93, .2, angle);
        }
        for (const side of [-1,1]) {
            hang(side*.44, 2.27, 1.62, .17, side*.08);
            hang(side*1.86, 1.78, 1.47, .17, side*.12);
        }
        for (const x of [-4.25, -2.75]) hang(x, 4.16, .76, .18, x > -3.5 ? .08 : -.08);
        hang(-5.98, 2.44, .7, .14, .05);
    }

    // The snow globe ornament: a glass ball on a gilt cap, hung by a ribbon,
    // with a snowman and two little firs standing on a drift inside. The scene
    // animates the flakes; the glass is drawn after them so they show through.
    function snowGlobe() {
        const { x, y, z, radius: r } = CHRISTMAS.globe;
        // Snow fills the bottom of the ball, banked against the glass, its top gently domed.
        const bank = [];
        for (let i = 0; i <= 12; i++) {
            const a = PI-i/12*(PI-1.88);
            bank.push(new THREE.Vector2(.97*r*sin(a), .97*r*cos(a)));
        }
        const rim = bank[bank.length-1];
        for (let i = 1; i <= 10; i++) {
            const f = i/10;
            bank.push(new THREE.Vector2(rim.x*(1-f), rim.y+(.2*r)*Math.sin(f*PI/2)));
        }
        const drift = new THREE.Mesh(new THREE.LatheGeometry(bank, 48), new THREE.MeshLambertMaterial({
            color: 0xe6edf7, side: THREE.DoubleSide,
        }));
        drift.position.set(x, y, z);
        scene.add(drift);
        const ground = y+rim.y+.2*r-.004;
        const at = (dx, dy, dz) => [x+dx, ground+dy, z+dz];
        icing(0xfbfdff, ...at(0,.018,0), .058);
        const snowman = makeSnowman();
        snowman.position.set(...at(0,.021,0));
        scene.add(snowman);
        for (const [dx,k] of [[-.075,1],[.074,.84]]) {
            tube(wood, ...at(dx,.002,-.021), .012,.034,.012);
            for (let i = 0; i < 3; i++) {
                const h = (.031+i*.026)*k, w = (.073-i*.013)*k;
                cone(0x12603a, ...at(dx,h,-.021), w,.054*k,w);
                cone(0xe4f4ff, ...at(dx,h+.013*k,-.021), w*.63,.034*k,w*.63);
            }
            berry(gold, ...at(dx,.113*k,-.021), .012);
        }
        // The glass, then its cap and the ribbon it hangs from.
        const glass = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.MeshPhongMaterial({
            color: 0xdbe8ff, transparent: true, opacity: .14, depthWrite: false,
            envMap: reflection, combine: THREE.AddOperation, reflectivity: .3, shininess: 160, specular: 0xffffff,
        }));
        glass.name = 'snow-globe';
        glass.position.set(x, y, z);
        glass.renderOrder = .5;
        scene.add(glass);
        brass(gold, x, y+r*.97, z, .07, .03, .07);
        brass(gold, x, y+r+.018, z, .05, .012, .05);
        ribbon(gold, x, y+r+.04, z, .05, .05, .05);
        satin(0xb10d1d, x, y+r+.13, z-.03, .014, .17, .004, 0, 0, -.2);
        return { globe: glass, snowman };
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
        for (let i = 0; i < 6; i++) holly(i%2 ? 0xe2c23a : 0x6a8a2a, x+(rand()-.5)*.04*s, y+.26*s, z+(rand()-.5)*.04*s, .018*s);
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
            bauble([red,gold,0x2c6b45][i%3], right-.24+.09*cos(a), shelves[2]+.11, z-.03+.09*sin(a), .085);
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

    // A painted wooden nutcracker. A guard wears a plain tall hat; a king a
    // gold crown, a long white beard and a sceptre; a soldier a tall bearskin
    // with a badge and a red plume.
    function nutcracker(x, y, z, jacket, trousers, hat, yaw, style = 'guard', stand = 0x1f5a36, k = 1) {
        const at = (dx, dy, dz) => [x+k*(dx*cos(yaw)+dz*sin(yaw)), y+k*dy, z+k*(-dx*sin(yaw)+dz*cos(yaw))];
        // The parts at the figure's scale.
        const size = part => (color, px, py, pz, w, h = w, d = w, ...turn) => part(color, px, py, pz, w*k, h*k, d*k, ...turn);
        const s = Object.fromEntries(Object.entries(carved).map(([name, part]) => [name, size(part)]));
        const skin = 0xf0c7a0;
        s.paint(stand, ...at(0,.016,0), .16, .032, .16);
        s.brass(gold, ...at(0,.034,0), .165, .006, .165);
        for (const side of [-1,1]) {
            s.paint(0x151112, ...at(side*.028,.075,.004), .044, .08, .05);
            s.paint(trousers, ...at(side*.026,.16,0), .04, .11, .04);
        }
        s.paint(jacket, ...at(0,.28,0), .11, .15, .1);
        s.paint(0x151112, ...at(0,.215,0), .114, .018, .104);
        s.lacquer(gold, ...at(0,.215,.052), .022, .02, .006, 0, yaw);
        for (const dy of [.245,.28,.315]) s.berry(gold, ...at(0,dy,.05), .014);
        for (const side of [-1,1]) {
            s.berry(gold, ...at(side*.058,.345,0), .04, .016, .04);
            s.paint(jacket, ...at(side*.068,.28,.004), .03, .13, .03);
            s.berry(skin, ...at(side*.068,.208,.01), .03);
        }
        if (style === 'king') {
            s.brass(gold, ...at(.068,.3,.03), .01, .28, .01);
            s.berry(gold, ...at(.068,.45,.03), .032);
            s.berry(0xc0121e, ...at(.068,.475,.03), .014);
        } else {
            s.brass(gold, ...at(.068,.26,.03), .008, .2, .008);
        }
        s.paint(skin, ...at(0,.39,0), .082, .09, .082);
        s.icing(0xffffff, ...at(0,.362,.024), .086, .06, .05);
        s.icing(0xffffff, ...at(0,.392,.038), .05, .016, .02);
        for (const side of [-1,1]) {
            s.berry(0x151112, ...at(side*.017,.408,.04), .012);
            s.berry(0xe07a74, ...at(side*.026,.393,.036), .018);
        }
        s.berry(skin, ...at(0,.397,.044), .02);
        if (style === 'king') {
            s.icing(0xffffff, ...at(0,.335,.028), .09, .12, .06);
            s.paint(0xa3101c, ...at(0,.468,0), .078, .06, .078);
            s.brass(gold, ...at(0,.444,0), .094, .03, .094);
            for (let k = 0; k < 6; k++) {
                const a = k*PI/3;
                s.cone(gold, ...at(.042*cos(a),.476,.042*sin(a)), .018, .036, .018);
            }
            s.berry(0xc0121e, ...at(0,.446,.048), .016);
            s.berry(gold, ...at(0,.505,0), .024);
        } else if (style === 'soldier') {
            s.paint(hat, ...at(0,.515,0), .1, .18, .1);
            s.brass(gold, ...at(0,.432,0), .103, .012, .103);
            s.lacquer(gold, ...at(0,.505,.05), .032, .036, .006, 0, yaw);
            s.icing(0xc0121e, ...at(.034,.6,0), .028, .075, .028);
            for (const side of [-1,1]) s.brass(gold, ...at(side*.04,.4,.01), .006, .05, .006);
        } else {
            s.paint(hat, ...at(0,.49,0), .088, .13, .088);
            s.brass(gold, ...at(0,.43,0), .092, .016, .092);
            s.brass(gold, ...at(0,.555,0), .092, .006, .092);
            s.icing(0xffffff, ...at(0,.575,0), .035, .045, .035);
        }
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
        // The gingerbread house furthest left, then the two nutcrackers.
        gingerbread(x-.6, .964, z+.02);
        nutcracker(x+.12, .964, z+.05, 0xb3121f, 0xf3ead8, 0x151112, .1);
        nutcracker(x+.72, .964, z+.05, 0x22408a, 0xb3121f, 0xa3101c, -.25);
        for (let i = 0; i <= 10; i++) {
            const gx = x-.5+i*.1;
            if (Math.abs(gx-x+.6) > .36 && Math.abs(gx-x-.12) > .1) greenery(gx, 1.0, z-.12, i);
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
        for (let i = 0; i < 5; i++) holly(0xa50e18, x+(i-2)*.028, y+h/2+.24+.012*(i%2), z+.13, .03);
    }

    room();
    const sleigh = windowView();
    hearth();
    tree();
    ceilingGarland();
    bookcase();
    sideboard();
    painting(7.3, 2.36);
    candyCanes();
    const { globe, snowman } = snowGlobe();
    batches.forEach(make => make());
    // The tour always looks in from the front, so the nearest boards go first.
    boards.build(scene, true);
    // One draw for each finish of masonry: plaster, stone and brick.
    for (const meshes of fixtures.values()) {
        scene.add(mergeMeshes(meshes, { nearFirst: true }));
        meshes.forEach(mesh => mesh.geometry.dispose());
    }
    return { char, steam, frost, picture, reflection, timber: oak, drawn, globe, snowman, sleigh, cull };
}
