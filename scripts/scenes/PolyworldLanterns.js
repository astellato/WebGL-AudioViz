/*
    PolyworldLanterns.js - lanterns released from land ahead of the flight
    on beats, as if by people below, rising and drifting with the same wind
    as the clouds until they fade near the cloud layer.

    Copyright © 2021 Anthony Stellato
*/

import { POLYWORLD as world } from '../config.js';
import { lanternVertex } from '../shaders/PolyworldExtras.js';
import { faceAt, sample } from './PolyworldMap.js';
import { extrasMaterial, flatGeometry, instanceAttribute, instancedMesh, seeded } from './PolyworldExtras.js';

const wrap = n => (n % world.size + world.size) % world.size;
const smoothstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a)/(b - a)));
    return t*t*(3 - 2*t);
};

function octahedron(r, h) {
    const ring = [[r,0,0],[0,0,r],[-r,0,0],[0,0,-r]];
    return ring.flatMap((p, i) => {
        const q = ring[(i+1) % 4];
        return [[p, q, [0,h,0]], [q, p, [0,-h,0]]];
    });
}

class PolyworldLanterns {
    constructor(map, uniforms, defines) {
        const { count } = world.lanterns;
        this.map = map;
        this.random = seeded(17);
        this.pool = Array.from({ length: count }, () => ({ x: 0, y: 0, z: 0, rise: 0, age: 0, life: 0, seed: 0 }));
        this.lights = uniforms.uLights.value;
        const s = world.lanterns.size;
        const geometry = flatGeometry(octahedron(.2*s, .3*s));
        this.lantern = instanceAttribute(geometry, 'aLantern', count, 4);
        const seed = instanceAttribute(geometry, 'aSeed', count, 1);
        this.pool.forEach((l, i) => seed.setX(i, l.seed = this.random()));
        this.meshes = [instancedMesh(geometry, extrasMaterial(uniforms, lanternVertex, defines), count)];
        this.time = this.next = 0;
    }

    release(flight) {
        const cfg = world.lanterns, random = this.random;
        const slot = this.pool.find(l => !l.life);
        if (!slot) return;
        // Someone on the ground lets each one go, so look for land in view.
        // Over open water there is no one to release it.
        const a = flight.angle;
        let x, z, face;
        for (let i = 0; i < cfg.tries && !face?.land; i++) {
            const ahead = cfg.reach[0] + random()*(cfg.reach[1] - cfg.reach[0]);
            const across = (random()*2 - 1)*(cfg.width[0] + cfg.width[1]*ahead);
            x = wrap(flight.x + Math.sin(a)*ahead + Math.cos(a)*across);
            z = wrap(flight.z - Math.cos(a)*ahead + Math.sin(a)*across);
            face = faceAt(this.map, x, z);
        }
        if (!face.land) return;
        // Roughly the grass height the terrain shader adds on hills.
        const hill = 1.17*Math.min(1, Math.max(0, (sample(x, z).coast - .1)/4.9));
        Object.assign(slot, {
            x, z, y: face.y + hill + .3, age: 0, life: cfg.lifeSeconds*(.75 + .5*random()),
            rise: cfg.rise[0] + random()*(cfg.rise[1] - cfg.rise[0]),
        });
    }

    update(flight, audio, beat, dt) {
        const cfg = world.lanterns;
        this.time += dt;
        if (beat.onBeat && this.time >= this.next) {
            this.next = this.time + cfg.interval;
            const n = 1 + Math.round((beat.strength ?? 0)*(cfg.perBeat - 1));
            for (let i = 0; i < n; i++) this.release(flight);
        }
        // The cloud field moves by the flight's wind, so these drift with it.
        const { bands } = flight;
        const wx = .34 + .82*bands.z, wz = -(.16 + .28*bands.y);
        this.pool.forEach((l, i) => {
            if (l.life) {
                l.age += dt;
                if (l.age >= l.life) l.life = 0;
                l.x = wrap(l.x + wx*dt);
                l.z = wrap(l.z + wz*dt);
                l.y += l.rise*dt;
            }
            this.lantern.setXYZW(i, l.x, l.y, l.z, l.life ? Math.max(1e-3, l.age/l.life) : 0);
        });
        this.lantern.needsUpdate = true;
        this.light(flight);
    }

    // The nearest lit lanterns, unwrapped around the camera, at the same
    // brightness and flicker the lantern shader gives them.
    light(flight) {
        const { size } = world;
        const near = [];
        for (const l of this.pool) {
            if (!l.life) continue;
            const t = l.age/l.life;
            const fade = smoothstep(0, .06, t)*(1 - smoothstep(.65, 1, t));
            if (!fade) continue;
            const x = l.x + size*Math.round((flight.x - l.x)/size);
            const z = l.z + size*Math.round((flight.z - l.z)/size);
            const flicker = 1 + .35*flight.bands.z*Math.sin(flight.flow*9 + l.seed*40);
            near.push({ x, z, y: l.y, w: fade*flicker, d: (x - flight.x)**2 + (z - flight.z)**2 });
        }
        near.sort((a, b) => a.d - b.d);
        this.lights.forEach((v, i) => {
            const l = near[i];
            if (l) v.set(l.x, l.y, l.z, l.w);
            else v.set(0, 0, 0, 0);
        });
    }
}

export { PolyworldLanterns };
