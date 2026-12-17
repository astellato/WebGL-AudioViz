/*
    ChristmasTrimmings.js - satin ribbon bows and striped candy canes, each
    built once as a unit geometry and instanced wherever the room is trimmed.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';

const { sin, cos, PI } = Math;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// Sweep a flat ribbon through samples of { at, across, width }. A notched
// ribbon has a V cut into its last end, as a ribbon tail is trimmed.
function sweep(samples, mesh, notch = 0) {
    const { positions, uvs, indices } = mesh;
    const base = positions.length/3;
    const p = new THREE.Vector3(), back = new THREE.Vector3();
    samples.forEach(({ at, across, width }, i) => {
        const last = notch && i === samples.length-1;
        if (last) back.subVectors(samples[i-1].at, at).normalize();
        for (let j = 0; j < 4; j++) {
            const s = j/3*2-1;
            p.copy(at).addScaledVector(across, s*width/2);
            if (last) p.addScaledVector(back, notch*(1-Math.abs(s)));
            positions.push(p.x, p.y, p.z);
            uvs.push(i/(samples.length-1), j/3);
        }
    });
    for (let i = 0; i < samples.length-1; i++) {
        for (let j = 0; j < 3; j++) {
            const k = base+i*4+j;
            indices.push(k, k+4, k+1, k+1, k+4, k+5);
        }
    }
}

// A loop runs out from the knot along `out`, rounds its end and comes back
// `bulge` away along `depth`. It is pinched where it is gathered into the
// knot and full at its end, and twists a little as if filled with air.
function loop(mesh, out, depth, across, length, bulge, width) {
    const samples = [];
    for (let i = 0; i <= 40; i++) {
        const a = 2*PI*i/40, f = (1-cos(a))/2, twist = .45*sin(a);
        samples.push({
            at: new THREE.Vector3().addScaledVector(out, length*f).addScaledVector(depth, bulge*sin(a)*(.4+.6*f)),
            across: across.clone().multiplyScalar(cos(twist)).addScaledVector(depth, sin(twist)).normalize(),
            width: width*(.3+.7*Math.sqrt(f)),
        });
    }
    sweep(samples, mesh);
}

// The knot: a short band wrapped round the gathered middle.
function knot(mesh) {
    const samples = [];
    for (let i = 0; i <= 24; i++) {
        const a = 2*PI*i/24;
        samples.push({ at: new THREE.Vector3(0, .07*cos(a), .05*sin(a)), across: X, width: .15 });
    }
    sweep(samples, mesh);
}

// A tail follows `path` (0 at the knot, 1 at its notched end) with its face
// turned toward `facing`, fluttering a little along the way.
function tail(mesh, path, facing, flutter) {
    const samples = [];
    const tangent = new THREE.Vector3();
    for (let i = 0; i <= 16; i++) {
        const v = i/16, at = path(v);
        tangent.subVectors(path(Math.min(1, v+.01)), path(Math.max(0, v-.01))).normalize();
        const across = new THREE.Vector3().crossVectors(tangent, facing).normalize()
            .applyAxisAngle(tangent, flutter*sin(PI*v));
        samples.push({ at, across, width: .19 });
    }
    sweep(samples, mesh, .07);
}

// About one unit across, its knot at the origin. A hanging bow (the wreath,
// the garlands, the painting) faces +z with its tails falling; a lid bow
// sits on a present, its loops standing up and its tails across the lid.
export function bowGeometry(lid = false) {
    const mesh = { positions: [], uvs: [], indices: [] };
    for (const side of [-1, 1]) {
        if (lid) {
            const rise = .72;
            const out = new THREE.Vector3(side*cos(rise), sin(rise), 0);
            const depth = new THREE.Vector3(-sin(rise), side*cos(rise), 0).multiplyScalar(side);
            loop(mesh, out, depth, Z, .4, .12, .22);
            const direction = new THREE.Vector3(side*.86, 0, .5).normalize();
            tail(mesh, v => direction.clone().multiplyScalar(.04+.34*v)
                .add(new THREE.Vector3(0, .012+.02*sin(PI*v)*(1-v), 0)), Y, .3*side);
        } else {
            const rise = .3;
            const out = new THREE.Vector3(side*cos(rise), sin(rise), 0);
            loop(mesh, out, Z, new THREE.Vector3(-out.y, out.x, 0), .46, .13, .24);
            tail(mesh, v => new THREE.Vector3(side*(.03+.2*v+.025*sin(2*PI*v)), -.05-.48*v, .03+.03*sin(PI*v)),
                Z, .5*side);
        }
    }
    knot(mesh);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(mesh.uvs, 2));
    geometry.setIndex(mesh.indices);
    // A lid bow's knot rests on the lid rather than sinking into it.
    if (lid) geometry.translate(0, .07, 0);
    geometry.computeVertexNormals();
    return geometry;
}

// A shaft with a round hook and a short end below it.
class CaneCurve extends THREE.Curve {
    constructor(hook = .2, end = .12) {
        super();
        this.hook = hook;
        this.end = end;
        this.length = 1+PI*hook+end;
    }

    getPoint(t, target = new THREE.Vector3()) {
        const { hook, end } = this, s = t*this.length;
        if (s < 1) return target.set(0, s, 0);
        if (s < 1+PI*hook) {
            const a = (s-1)/hook;
            return target.set(hook*(cos(a)-1), 1+hook*sin(a), 0);
        }
        return target.set(-2*hook, 1-Math.min(end, s-1-PI*hook), 0);
    }
}

// Hangs from the origin, the crown of its hook: the shaft falls about one
// unit below it, the hook opening toward -x. Its texture coordinates run
// along the cane and round it, for the stripes.
export function caneGeometry() {
    const curve = new CaneCurve();
    return dropStraightRings(new THREE.TubeGeometry(curve, 96, .05, 10, false).translate(curve.hook, -1-curve.hook, 0));
}

// Whether ring `i` of a tube is what its kept neighbours `a` and `b` give
// where it sits: position, normal and texture coordinates all.
function between(attributes, ring, a, i, b) {
    const t = (i-a)/(b-a);
    for (const name of ['position', 'normal', 'uv']) {
        const { array, itemSize } = attributes[name];
        for (let j = 0; j < ring*itemSize; j++) {
            const at = k => array[k*ring*itemSize+j];
            if (Math.abs(at(i)-(at(a)+(at(b)-at(a))*t)) > 1e-6) return false;
        }
    }
    return true;
}

/**
 * Join the rings a tube spends on its straight runs. Rings there lie evenly
 * spaced on the lines between their neighbours, with the same normals and
 * stripes running along evenly, so one long quad per side gives the same
 * surface. Vertices stay where they are; only the triangles change.
 */
export function dropStraightRings(tube) {
    const { tubularSegments, radialSegments, closed } = tube.parameters;
    if (closed) return tube;
    const ring = radialSegments+1;
    const kept = [0];
    for (let i = 1; i < tubularSegments; i++) {
        if (!between(tube.attributes, ring, kept.at(-1), i, i+1)) kept.push(i);
    }
    kept.push(tubularSegments);
    const indices = [];
    for (let k = 1; k < kept.length; k++) {
        const from = ring*kept[k-1], to = ring*kept[k];
        for (let j = 1; j <= radialSegments; j++) {
            // TubeGeometry's own quad and winding, between kept rings.
            indices.push(from+j-1, to+j-1, from+j, to+j-1, to+j, from+j);
        }
    }
    tube.setIndex(indices);
    return tube;
}

// A 2D canvas to paint a texture on, or null where there is no DOM (tests):
// the texture is then left blank and the part keeps its plain colour.
function easel(width, height) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d') && canvas;
}

function painted(canvas) {
    const map = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture();
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
}

// One cutout for the entire procession, including reins, runners and antlers.
export function sleighSilhouette() {
    const canvas = easel(768, 192);
    const g = canvas?.getContext('2d');
    if (g) {
        g.scale(2, 2);
        g.fillStyle = g.strokeStyle = '#090f23';
        g.lineCap = g.lineJoin = 'round';
        const fill = path => g.fill(new Path2D(path));
        const line = (width, path) => {
            g.lineWidth = width;
            g.stroke(new Path2D(path));
        };
        // Sack, stocking cap, beard and outstretched mitten.
        fill('M14 59Q2 35 25 28L19 19L34 23L31 29Q48 29 49 53Z');
        fill('M34 59Q36 38 53 31Q47 21 55 15L37 21Q56 -2 69 17L71 24L77 27L72 30L71 39L64 36Q77 43 90 35L94 41L74 51L72 62Z');
        fill('M34 21a4 4 0 1 0 8 0a4 4 0 1 0 -8 0');
        fill('M3 42Q28 42 39 56H80Q94 56 99 45Q108 40 110 49Q100 46 100 59Q99 73 77 74H34Q18 73 15 57Q13 47 3 42');
        line(4, 'M12 84H96Q118 84 114 69Q110 63 106 69M30 84L40 71M76 84L82 71');
        line(1.7, 'M87 39Q136 73 199 42Q260 61 317 33');
        for (const [x,y] of [[128,17],[249,6]]) {
            g.save();
            g.translate(x,y);
            fill('M24 33L14 22Q22 21 31 27C49 19 67 34 79 21L87 12L97 15L105 20L102 25L91 24L81 40Q73 48 52 41L37 43L25 39Z');
            line(5, 'M32 36L20 49L4 53M39 37L35 53L20 65M69 38L93 36L110 48M73 40L94 51L100 62');
            line(2.8, 'M89 16Q80 13 76 2M83 11L72 9L68 5M91 15L89 5L94 1M89 9L85 4');
            g.restore();
        }
    }
    return painted(canvas);
}

// Names embroidered in satin stitch, one per band of the atlas, top to bottom.
// Each entry is [text, thread colour]; a newline in the text breaks the line.
// Letters are spaced a little apart, as stitched letters are.
export const nameTile = { width: 512, height: 184 };
export function embroideredNames(entries) {
    const { width, height } = nameTile;
    const canvas = easel(width, height*entries.length);
    const g = canvas?.getContext('2d');
    entries.forEach(([text, thread], i) => {
        if (!g) return;
        const lines = text.split('\n');
        const top = i*height;
        g.save();
        g.beginPath();
        g.rect(0, top, width, height);
        g.clip();
        const font = size => `bold ${size}px Georgia, "Times New Roman", serif`;
        // Width of a line at a size, with the spacing between its letters.
        const measure = (line, size) => {
            g.font = font(size);
            return [...line].reduce((sum, c) => sum+g.measureText(c).width, 0)+(line.length-1)*size*spacing;
        };
        const spacing = .09;
        let size = height*(lines.length > 1 ? .44 : .7);
        size *= Math.min(1, width*.86/Math.max(...lines.map(line => measure(line, size))));
        g.font = font(size);
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        // Each letter on its own, outline first, then the thread over it.
        const letters = draw => lines.forEach((line, k) => {
            let x = (width-measure(line, size))/2;
            const y = top+height/2+(k-(lines.length-1)/2)*size*.98;
            for (const c of line) {
                draw(c, x, y);
                x += g.measureText(c).width+size*spacing;
            }
        });
        g.lineWidth = size*.09;
        g.strokeStyle = 'rgba(30,12,10,1)';
        letters((c, x, y) => g.strokeText(c, x, y));
        g.fillStyle = thread;
        letters((c, x, y) => g.fillText(c, x, y));
        // Satin stitches: fine slanted highlights laid over the thread only.
        g.globalCompositeOperation = 'source-atop';
        g.strokeStyle = 'rgba(255,240,220,.28)';
        g.lineWidth = 1.4;
        for (let x = -height; x < width; x += 4.5) {
            g.beginPath();
            g.moveTo(x, top+height);
            g.lineTo(x+height*.55, top);
            g.stroke();
        }
        g.restore();
    });
    return painted(canvas);
}

// A square crocheted doily: a scalloped border, a band of eyelets, an open
// filet net, a flower in each corner and a round medallion in the middle,
// cut out of the alpha so the table shows through the holes.
export function laceDoily() {
    const size = 1024, c = size/2, edge = 40;
    const canvas = easel(size, size);
    const g = canvas?.getContext('2d');
    if (g) {
        const hole = (x, y, r) => {
            g.beginPath();
            g.arc(x, y, r, 0, 2*Math.PI);
            g.fill();
        };
        const petal = (x, y, a, length, breadth) => {
            g.beginPath();
            g.ellipse(x, y, length, breadth, a, 0, 2*Math.PI);
            g.fill();
        };
        const ring = (count, radius, draw, cx = c, cy = c) => {
            for (let i = 0; i < count; i++) {
                const a = 2*Math.PI*i/count;
                draw(cx+radius*Math.cos(a), cy+radius*Math.sin(a), a);
            }
        };
        // Along all four sides, k steps from one corner to the next.
        const border = (inset, count, draw) => {
            for (let i = 0; i <= count; i++) {
                const t = inset+(size-2*inset)*i/count;
                for (const [x, y] of [[t, inset], [t, size-inset], [inset, t], [size-inset, t]]) draw(x, y);
            }
        };
        g.fillStyle = '#fbf6ec';
        g.fillRect(edge, edge, size-2*edge, size-2*edge);
        border(edge, 24, (x, y) => hole(x, y, edge*.95));
        g.globalCompositeOperation = 'destination-out';
        border(edge-8, 24, (x, y) => hole(x, y, 9));
        border(88, 30, (x, y) => hole(x, y, 7));
        border(118, 24, (x, y) => hole(x, y, 5));
        // Filet net between the border and the medallion.
        for (let y = 150; y < size-150; y += 26) {
            for (let x = 150; x < size-150; x += 26) {
                const corner = Math.min(Math.hypot(x-200, y-200), Math.hypot(x-size+200, y-200),
                    Math.hypot(x-200, y-size+200), Math.hypot(x-size+200, y-size+200));
                if (Math.hypot(x-c, y-c) > 250 && corner > 70) g.fillRect(x-8, y-8, 16, 16);
            }
        }
        // Corner flowers.
        for (const [cx, cy] of [[200, 200], [size-200, 200], [200, size-200], [size-200, size-200]]) {
            ring(8, 34, (x, y, a) => petal(x, y, a, 22, 9), cx, cy);
            hole(cx, cy, 8);
        }
        // The medallion.
        ring(40, 232, (x, y) => hole(x, y, 8));
        ring(24, 196, (x, y, a) => petal(x, y, a, 24, 9));
        ring(48, 160, (x, y) => hole(x, y, 5));
        ring(16, 122, (x, y, a) => petal(x, y, a, 26, 11));
        ring(36, 84, (x, y) => hole(x, y, 6));
        ring(12, 50, (x, y, a) => petal(x, y, a, 20, 8));
        hole(c, c, 10);
        // Thread texture: fine strands across the work.
        g.globalCompositeOperation = 'source-atop';
        g.strokeStyle = 'rgba(160,140,110,.22)';
        g.lineWidth = 1.5;
        for (let r = 10; r < 250; r += 9) {
            g.beginPath();
            g.arc(c, c, r, 0, 2*Math.PI);
            g.stroke();
        }
        for (let t = edge; t < size-edge; t += 9) {
            g.beginPath();
            g.moveTo(t, edge);
            g.lineTo(t, size-edge);
            g.stroke();
        }
    }
    return painted(canvas);
}

// A turned silver candlestick, `height` tall: a round stepped foot with a
// gadrooned edge, a dome rising to a knop, a vase-shaped baluster stem, a
// second knop, an urn-shaped cup and a flared drip pan, its rim gadrooned too,
// round a socket 5 cm across for the candle. The stem takes up the height.
export function candlestickGeometry(height) {
    const foot = .1+.05*Math.min(1, height/.65);
    const stem = Math.max(.02, height-.245);
    const profile = [
        [0, 0], [foot*.98, 0], [foot, .005], [foot*1.03, .012], [foot, .02], [foot*.93, .026],
        [foot*.88, .032], [foot*.84, .038], [foot*.72, .046], [foot*.54, .06], [foot*.4, .075], [.042, .09],
        [.032, .1], [.04, .108], [.046, .116], [.038, .124], [.026, .13],
    ];
    for (let i = 1; i <= 10; i++) {
        const t = i/10;
        profile.push([.024+.024*Math.sin(Math.PI*t**.8), .13+stem*t]);
    }
    const top = height;
    profile.push(
        [.03, top-.11], [.038, top-.104], [.03, top-.097], [.022, top-.09],
        [.03, top-.085], [.046, top-.06], [.054, top-.035], [.05, top-.02],
        [.058, top-.012], [.084, top-.007], [.095, top-.002], [.093, top], [.05, top], [.05, top-.03], [0, top-.03],
    );
    const segments = 112;
    const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
    // Gadroons: 28 rounded flutes round the foot's edge and the drip pan's rim.
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
        const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
        const band = py < .022 && py > .002 ? Math.sin(Math.PI*(py-.002)/.02) :
            py > top-.009 && py < top-.001 ? Math.sin(Math.PI*(py-top+.009)/.008) : 0;
        if (!band) continue;
        const flute = 1+.035*band*Math.abs(Math.cos(14*Math.atan2(px, pz)));
        position.setXYZ(i, px*flute, py, pz*flute);
    }
    geometry.computeVertexNormals();
    // The lathe's first and last columns meet at a seam: share their normals.
    const { normal } = geometry.attributes, n = profile.length, v = new THREE.Vector3();
    for (let j = 0; j < n; j++) {
        const a = j, b = segments*n+j;
        v.set(normal.getX(a)+normal.getX(b), normal.getY(a)+normal.getY(b), normal.getZ(a)+normal.getZ(b)).normalize();
        normal.setXYZ(a, v.x, v.y, v.z);
        normal.setXYZ(b, v.x, v.y, v.z);
    }
    return geometry;
}

// A stuffed toy is one soft surface: its parts are rounded cones and balls
// blended smoothly where they meet, as stuffing fills a sewn skin. Each part
// is { a, b, ra, rb, k }: a cone from a (radius ra) to b (radius rb), or a ball
// when b is left out, blended into the rest over k metres.
function softDistance(parts, x, y, z) {
    let d = Infinity;
    for (const part of parts) {
        const { a, b, ra, rb = ra, k } = part;
        let px = x-a[0], py = y-a[1], pz = z-a[2], r = ra;
        if (b) {
            // The cone's axis and its squared length, worked out once.
            const axis = part.axis ??= [b[0]-a[0], b[1]-a[1], b[2]-a[2], (b[0]-a[0])**2+(b[1]-a[1])**2+(b[2]-a[2])**2];
            const t = Math.max(0, Math.min(1, (px*axis[0]+py*axis[1]+pz*axis[2])/axis[3]));
            px -= axis[0]*t;
            py -= axis[1]*t;
            pz -= axis[2]*t;
            r = ra+(rb-ra)*t;
        }
        const e = Math.sqrt(px*px+py*py+pz*pz)-r;
        if (d === Infinity) d = e;
        else {
            const h = Math.max(k-Math.abs(d-e), 0)/k;
            d = Math.min(d, e)-h*h*k*.25;
        }
    }
    // Soft creases where the cloth gives under its own weight.
    return d+.0006*Math.sin(x*230+y*70+Math.sin(z*90)*2)*Math.sin(y*190-z*110+Math.sin(x*120)*2)+
        .0004*Math.sin(z*330+x*150-y*60);
}

// Mesh the surface of soft parts by surface nets: a vertex in each grid cell
// the surface crosses, at the mean of the crossings on the cell's edges, and
// a quad across each crossed grid edge. Normals come from the field's slope.
export function softGeometry(parts, min, max, step) {
    const field = (x, y, z) => softDistance(parts, x, y, z);
    const n = [0, 1, 2].map(axis => Math.ceil((max[axis]-min[axis])/step)+1);
    const [nx, ny, nz] = n;
    const values = new Float32Array(nx*ny*nz);
    const at = (i, j, k) => i+nx*(j+ny*k);
    // Sample in blocks: a block whose centre lies further from the surface
    // than its corners do takes the centre's value throughout, since only the
    // samples beside the surface need their own.
    const block = 4, reach = block*step*.9;
    for (let k0 = 0; k0 < nz; k0 += block) for (let j0 = 0; j0 < ny; j0 += block) for (let i0 = 0; i0 < nx; i0 += block) {
        const centre = field(min[0]+(i0+1.5)*step, min[1]+(j0+1.5)*step, min[2]+(k0+1.5)*step);
        const far = Math.abs(centre) > reach*1.5;
        for (let k = k0; k < Math.min(nz, k0+block); k++) {
            for (let j = j0; j < Math.min(ny, j0+block); j++) {
                for (let i = i0; i < Math.min(nx, i0+block); i++) {
                    values[at(i, j, k)] = far ? centre : field(min[0]+i*step, min[1]+j*step, min[2]+k*step);
                }
            }
        }
    }
    const corners = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
    const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
    const cell = new Int32Array((nx-1)*(ny-1)*(nz-1)).fill(-1);
    const cellAt = (i, j, k) => i+(nx-1)*(j+(ny-1)*k);
    const positions = [], normals = [], indices = [];
    const gradient = (x, y, z) => {
        const e = step*.5;
        const g = [field(x+e,y,z)-field(x-e,y,z), field(x,y+e,z)-field(x,y-e,z), field(x,y,z+e)-field(x,y,z-e)];
        const length = Math.hypot(...g) || 1;
        return g.map(v => v/length);
    };
    const v = new Float32Array(8);
    const offsets = corners.map(([a, b, c]) => a+nx*(b+ny*c));
    for (let k = 0; k < nz-1; k++) for (let j = 0; j < ny-1; j++) for (let i = 0; i < nx-1; i++) {
        const base = at(i, j, k);
        let inside = 0;
        for (let m = 0; m < 8; m++) {
            v[m] = values[base+offsets[m]];
            if (v[m] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (const [p, q] of edges) {
            if ((v[p] < 0) === (v[q] < 0)) continue;
            const t = v[p]/(v[p]-v[q]);
            sx += corners[p][0]+(corners[q][0]-corners[p][0])*t;
            sy += corners[p][1]+(corners[q][1]-corners[p][1])*t;
            sz += corners[p][2]+(corners[q][2]-corners[p][2])*t;
            count++;
        }
        const x = min[0]+(i+sx/count)*step, y = min[1]+(j+sy/count)*step, z = min[2]+(k+sz/count)*step;
        cell[cellAt(i, j, k)] = positions.length/3;
        positions.push(x, y, z);
        normals.push(...gradient(x, y, z));
    }
    const quad = (a, b, c, d) => {
        if ([a, b, c, d].some(q => q < 0)) return;
        // Wind it to face out of the surface.
        const p = q => [positions[3*q], positions[3*q+1], positions[3*q+2]];
        const [pa, pb, pc] = [p(a), p(b), p(c)];
        const u = pb.map((w, m) => w-pa[m]), w = pc.map((s, m) => s-pa[m]);
        const face = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
        const out = normals[3*a]*face[0]+normals[3*a+1]*face[1]+normals[3*a+2]*face[2];
        if (out > 0) indices.push(a, b, c, a, c, d);
        else indices.push(a, c, b, a, d, c);
    };
    for (let k = 1; k < nz-1; k++) for (let j = 1; j < ny-1; j++) for (let i = 0; i < nx-1; i++) {
        if ((values[at(i, j, k)] < 0) !== (values[at(i+1, j, k)] < 0)) {
            quad(cell[cellAt(i, j-1, k-1)], cell[cellAt(i, j, k-1)], cell[cellAt(i, j, k)], cell[cellAt(i, j-1, k)]);
        }
    }
    for (let k = 1; k < nz-1; k++) for (let j = 0; j < ny-1; j++) for (let i = 1; i < nx-1; i++) {
        if ((values[at(i, j, k)] < 0) !== (values[at(i, j+1, k)] < 0)) {
            quad(cell[cellAt(i-1, j, k-1)], cell[cellAt(i, j, k-1)], cell[cellAt(i, j, k)], cell[cellAt(i-1, j, k)]);
        }
    }
    for (let k = 0; k < nz-1; k++) for (let j = 1; j < ny-1; j++) for (let i = 1; i < nx-1; i++) {
        if ((values[at(i, j, k)] < 0) !== (values[at(i, j, k+1)] < 0)) {
            quad(cell[cellAt(i-1, j-1, k)], cell[cellAt(i, j-1, k)], cell[cellAt(i, j, k)], cell[cellAt(i-1, j, k)]);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    // The cloth is projected from three sides in the shader; these are unused.
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length/3*2), 2));
    geometry.setIndex(indices);
    return geometry;
}

// The point where a ray from `from` along `direction` first meets the surface.
export function softSurface(parts, from, direction) {
    const p = [...from];
    for (let i = 0; i < 200; i++) {
        const d = softDistance(parts, ...p);
        if (d < 1e-4) break;
        for (let m = 0; m < 3; m++) p[m] += direction[m]*d;
    }
    return p;
}

// A polar bear peluche slumped where it was dropped: sitting, leaning over to
// its right (-x) and forward, head drooping, arms limp, legs splayed. Facing
// +z, sitting on y = 0, about 31 cm tall.
export const polarBear = {
    head: [-.035, .232, .066],
    parts: [
        { a: [0, .064, 0], b: [-.022, .165, .022], ra: .079, rb: .058, k: .02 },
        { a: [.002, .08, .03], ra: .066, k: .03 },
        { a: [-.035, .232, .066], ra: .066, k: .028 },
        { a: [-.036, .222, .1], b: [-.042, .21, .146], ra: .034, rb: .024, k: .02 },
        { a: [-.088, .27, .048], ra: .022, k: .012 },
        { a: [.012, .287, .046], ra: .021, k: .012 },
        { a: [-.044, .044, .032], b: [-.088, .034, .168], ra: .043, rb: .035, k: .03 },
        { a: [.046, .044, .032], b: [.098, .034, .158], ra: .043, rb: .035, k: .03 },
        // Start inside the chest for rounded shoulders, tapering to loose paws.
        { a: [-.065, .154, .018], b: [-.146, .07, .08], ra: .034, rb: .025, k: .025 },
        { a: [.035, .161, .03], b: [.124, .108, .12], ra: .034, rb: .025, k: .025 },
    ],
};

// Woven cotton: fine warp and weft threads, slubbed and a little uneven.
export function cottonWeave() {
    const size = 256;
    const canvas = easel(size, size);
    const g = canvas?.getContext('2d');
    if (g) {
        let state = 7;
        const rand = () => (state = (state*16807)%2147483647)/2147483647;
        g.fillStyle = '#ede9e0';
        g.fillRect(0, 0, size, size);
        for (let t = 0; t < size; t += 4) {
            for (const across of [false, true]) {
                const shade = 225+Math.floor(rand()*30);
                g.strokeStyle = `rgba(${shade},${shade-3},${shade-10},${.4+rand()*.3})`;
                g.lineWidth = 2+rand()*.6;
                g.beginPath();
                if (across) {
                    g.moveTo(0, t+.5);
                    g.lineTo(size, t+.5);
                } else {
                    g.moveTo(t+2.5, 0);
                    g.lineTo(t+2.5, size);
                }
                g.stroke();
            }
        }
        // Where each thread passes under the other, a little shadow.
        g.fillStyle = 'rgba(110,100,90,.16)';
        for (let y = 0; y < size; y += 4) for (let x = (y/4)%2 ? 0 : 2; x < size; x += 4) g.fillRect(x, y, 2, 2);
        for (let i = 0; i < 300; i++) {
            g.fillStyle = `rgba(255,255,255,${rand()*.25})`;
            g.fillRect(rand()*size, rand()*size, 1+rand()*5, 1);
        }
    }
    const map = painted(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return map;
}

// Cut-out shapes for homemade ornaments, about one unit across, standing in
// the x-y plane, `depth` thick and centred on it: a salt-dough heart, a
// lopsided hand-cut star and a felt gingerbread man.
function cutout(shape, depth) {
    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelThickness: depth*.3, bevelSize: depth*.35, bevelSegments: 2, curveSegments: 10,
    });
    return geometry.translate(0, 0, -depth/2);
}

export function heartGeometry(depth = .1) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -.45);
    shape.bezierCurveTo(-.2, -.25, -.52, -.05, -.48, .2);
    shape.bezierCurveTo(-.44, .45, -.1, .5, 0, .26);
    shape.bezierCurveTo(.1, .5, .44, .45, .48, .2);
    shape.bezierCurveTo(.52, -.05, .2, -.25, 0, -.45);
    return cutout(shape, depth);
}

export function starCutGeometry(depth = .1) {
    // Points of uneven length, as scissors or a blunt knife leave them.
    const reach = [.5, .44, .53, .46, .49], waist = [.21, .24, .2, .23, .22];
    const points = [];
    for (let i = 0; i < 5; i++) {
        const a = Math.PI/2+i*2*Math.PI/5, b = a+Math.PI/5;
        points.push(new THREE.Vector2(reach[i]*Math.cos(a), reach[i]*Math.sin(a)),
            new THREE.Vector2(waist[i]*Math.cos(b), waist[i]*Math.sin(b)));
    }
    return cutout(new THREE.Shape(points), depth);
}

export function gingerbreadGeometry(depth = .1) {
    const half = [[0,.5],[.15,.43],[.11,.3],[.36,.27],[.42,.17],[.34,.1],[.14,.1],[.18,-.12],[.31,-.43],[.21,-.52],[.04,-.25]];
    const outline = [...half, ...half.slice(1).reverse().map(([x, y]) => [-x, y])]
        .map(([x, y]) => new THREE.Vector2(x, y));
    const shape = new THREE.Shape();
    shape.moveTo(outline[0].x, outline[0].y);
    shape.splineThru([...outline.slice(1), outline[0]]);
    return cutout(shape, depth);
}

// A child's crayon drawing on school paper, signed. Strokes wobble and
// overlap, scribbled fills leave paper showing, the letters lean.
export function crayonDrawing(artist, scene, seed = 1) {
    const size = 256;
    const canvas = easel(size, size);
    const g = canvas?.getContext('2d');
    if (g) {
        let state = seed*9301+49297;
        const rand = () => (state = (state*9301+49297)%233280)/233280;
        const jitter = v => v+(rand()-.5)*5;
        g.fillStyle = '#f6f1e4';
        g.fillRect(0, 0, size, size);
        g.lineCap = g.lineJoin = 'round';
        const stroke = (color, width, points) => {
            for (let pass = 0; pass < 2; pass++) {
                g.strokeStyle = color;
                g.globalAlpha = pass ? .55 : .9;
                g.lineWidth = width*(pass ? .6 : 1);
                g.beginPath();
                points.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](jitter(x), jitter(y)));
                g.stroke();
            }
            g.globalAlpha = 1;
        };
        // Back-and-forth scribble filling a polygon's bounding box, clipped to it.
        const scribble = (color, polygon, step = 7) => {
            g.save();
            g.beginPath();
            polygon.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y));
            g.closePath();
            g.clip();
            const ys = polygon.map(p => p[1]), xs = polygon.map(p => p[0]);
            const zig = [];
            for (let y = Math.min(...ys); y < Math.max(...ys); y += step) {
                zig.push([Math.min(...xs)-6, y], [Math.max(...xs)+6, y+step/2]);
            }
            stroke(color, 5, zig);
            g.restore();
            stroke(color, 4, [...polygon, polygon[0]]);
        };
        if (scene === 'tree') {
            scribble('#2e8b3a', [[128,34],[200,190],[56,190]]);
            scribble('#8a4a1e', [[116,190],[140,190],[140,214],[116,214]]);
            stroke('#f2c21b', 6, [[128,18],[136,40],[112,28],[144,28],[120,40],[128,18]]);
            for (const [x, y, c] of [[100,120,'#d81e2c'],[150,150,'#2a5bd7'],[120,165,'#f2c21b'],[160,110,'#d81e2c']]) {
                g.fillStyle = c;
                g.beginPath();
                g.arc(jitter(x), jitter(y), 7, 0, 2*Math.PI);
                g.fill();
            }
            scribble('#d81e2c', [[160,196],[204,196],[204,226],[160,226]], 6);
            stroke('#2a5bd7', 4, [[182,196],[182,226]]);
        } else {
            // The house with smoke, the family and the cat.
            scribble('#d81e2c', [[40,112],[150,112],[150,190],[40,190]]);
            scribble('#3b2a8a', [[30,114],[95,54],[160,114]]);
            stroke('#555', 4, [[128,70],[128,46],[140,46],[140,82]]);
            stroke('#999', 3, [[134,40],[124,30],[140,22],[128,12]]);
            scribble('#f2c21b', [[60,135],[82,135],[82,155],[60,155]], 5);
            scribble('#6b3a1e', [[104,150],[126,150],[126,190],[104,190]], 5);
            [[176,150,1],[198,150,1],[218,165,.7],[236,168,.65]].forEach(([x, y, k], i) => {
                const c = ['#2a5bd7','#c2185b','#2e8b3a','#e67e22'][i];
                g.strokeStyle = c;
                g.lineWidth = 3;
                g.beginPath();
                g.arc(x, y-28*k, 8*k, 0, 2*Math.PI);
                g.stroke();
                stroke(c, 3, [[x, y-20*k], [x, y+12*k]]);
                stroke(c, 3, [[x-10*k, y-8*k], [x+10*k, y-8*k]]);
                stroke(c, 3, [[x-8*k, y+30*k], [x, y+12*k], [x+8*k, y+30*k]]);
            });
            // The cat.
            stroke('#333', 3, [[200,205],[230,205],[232,192],[226,186],[222,194],[214,194],[208,186],[204,194]]);
            stroke('#333', 3, [[230,205],[244,196]]);
        }
        for (let i = 0; i < 18; i++) {
            g.fillStyle = '#7fb0e8';
            g.beginPath();
            g.arc(rand()*size, rand()*70+6, 2.5, 0, 2*Math.PI);
            g.fill();
        }
        // The signature, big and leaning.
        g.fillStyle = '#2a2a7a';
        g.font = 'bold 30px "Comic Sans MS", "Chalkboard SE", "Marker Felt", sans-serif';
        g.textBaseline = 'alphabetic';
        let x = 22;
        for (const c of artist.toUpperCase()) {
            g.save();
            g.translate(x, 246+(rand()-.5)*6);
            g.rotate((rand()-.5)*.35);
            g.fillText(c, 0, 0);
            g.restore();
            x += g.measureText(c).width+4;
        }
    }
    return painted(canvas);
}

// A Fair Isle glaze wrapping the mug: cranberry red, cream bands of
// snowflakes and zigzags, and a scatter of small flakes. Seamless around.
export function fairIsleGlaze() {
    const width = 1024, height = 384;
    const canvas = easel(width, height);
    const g = canvas?.getContext('2d');
    if (g) {
        const red = '#a3111d', cream = '#f6ecd8', green = '#1f5a3a';
        g.fillStyle = red;
        g.fillRect(0, 0, width, height);
        const band = (y, h) => {
            g.fillStyle = cream;
            g.fillRect(0, y, width, h);
            g.fillStyle = green;
            const step = width/32;
            for (let i = 0; i < 32; i++) {
                g.beginPath();
                g.moveTo(i*step, y+h*.82);
                g.lineTo((i+.5)*step, y+h*.18);
                g.lineTo((i+1)*step, y+h*.82);
                g.closePath();
                g.fill();
            }
            g.fillStyle = red;
            for (let i = 0; i < 32; i++) g.fillRect((i+.4)*step, y+h*.62, step*.2, step*.2);
        };
        band(22, 46);
        band(height-68, 46);
        const flake = (x, y, r, lineWidth) => {
            g.strokeStyle = cream;
            g.lineWidth = lineWidth;
            g.lineCap = 'round';
            for (let k = 0; k < 6; k++) {
                const a = k*Math.PI/3, dx = Math.cos(a), dy = Math.sin(a);
                g.beginPath();
                g.moveTo(x, y);
                g.lineTo(x+dx*r, y+dy*r);
                for (const f of [.5, .75]) {
                    const bx = x+dx*r*f, by = y+dy*r*f, b = r*.28;
                    for (const side of [-1, 1]) {
                        const c = a+side*Math.PI/4;
                        g.moveTo(bx, by);
                        g.lineTo(bx+Math.cos(c)*b, by+Math.sin(c)*b);
                    }
                }
                g.stroke();
            }
        };
        // Six large flakes round the mug, small ones between, each wrapped across the seam.
        for (let i = 0; i < 6; i++) {
            for (const shift of [-width, 0, width]) {
                flake((i+.5)*width/6+shift, height*.5, 64, 7);
                flake((i+1)*width/6+shift, height*.33, 18, 3.5);
                flake((i+1)*width/6+shift, height*.68, 14, 3);
            }
        }
    }
    const map = painted(canvas);
    map.wrapS = THREE.RepeatWrapping;
    return map;
}

// Red and white spiral stripes for a cane: a broad band and a fine one.
export const caneTurns = 8;
export function caneStripes() {
    const w = 256, h = 16, data = new Uint8Array(w*h*4);
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const t = (i/w*caneTurns+j/h)%1;
            const red = t < .3 || (t > .5 && t < .56);
            data.set(red ? [198, 20, 32, 255] : [250, 246, 238, 255], (j*w+i)*4);
        }
    }
    const map = new THREE.DataTexture(data, w, h);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
}
