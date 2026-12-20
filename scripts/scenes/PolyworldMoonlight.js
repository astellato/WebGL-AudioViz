/*
    PolyworldMoonlight.js - shafts of moonlight for the night variant. Each
    is born somewhere ahead of the flight, drifts with the cloud wind and
    fades out again; the terrain lights a pool where it meets the ground.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { POLYWORLD as world } from '../config.js';
import { moonVertex, moonFragment } from '../shaders/PolyworldExtras.js';
import { flatGeometry, instanceAttribute, instancedMesh, seeded } from './PolyworldExtras.js';

const tau = 2 * Math.PI;
const wrap = n => (n % world.size + world.size) % world.size;
const smoothstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a)/(b - a)));
    return t*t*(3 - 2*t);
};

// A faceted unit tube from y = 0 to 1, open at both ends.
function tube(sides) {
    const ring = Array.from({ length: sides }, (_, i) => [Math.cos(tau*i/sides), Math.sin(tau*i/sides)]);
    return ring.flatMap(([x0, z0], i) => {
        const [x1, z1] = ring[(i+1) % sides];
        return [[[x0,0,z0],[x1,0,z1],[x1,1,z1]], [[x0,0,z0],[x1,1,z1],[x0,1,z0]]];
    });
}

class PolyworldMoonlight {
    constructor(uniforms, defines) {
        const cfg = world.moonlight;
        this.random = seeded(23);
        this.shafts = Array.from({ length: cfg.shafts }, () => ({ x: 0, z: 0, radius: 0, age: 0, life: 0 }));
        // Stagger the first births so the shafts never fade in together.
        this.shafts.forEach((s, i) => { s.age = -i*1.8; });
        this.pools = uniforms.uMoon.value;
        const geometry = flatGeometry(tube(6));
        this.shaft = instanceAttribute(geometry, 'aShaft', cfg.shafts, 4);
        const material = new THREE.ShaderMaterial({
            vertexShader: moonVertex, fragmentShader: moonFragment,
            uniforms, side: THREE.DoubleSide,
            defines: { ...defines, MOON_TOP: cfg.top.toFixed(2), MOON_BEAM: cfg.beam.toFixed(3) },
            blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        });
        this.meshes = [instancedMesh(geometry, material, cfg.shafts)];
    }

    place(s, flight) {
        const cfg = world.moonlight, random = this.random;
        const a = flight.angle;
        const ahead = cfg.reach[0] + random()*(cfg.reach[1] - cfg.reach[0]);
        const across = (random()*2 - 1)*(cfg.width[0] + cfg.width[1]*ahead);
        s.x = wrap(flight.x + Math.sin(a)*ahead + Math.cos(a)*across);
        s.z = wrap(flight.z - Math.cos(a)*ahead + Math.sin(a)*across);
        s.radius = cfg.radius[0] + random()*(cfg.radius[1] - cfg.radius[0]);
        s.life = cfg.lifeSeconds[0] + random()*(cfg.lifeSeconds[1] - cfg.lifeSeconds[0]);
        s.age = 0;
    }

    update(flight, audio, beat, dt) {
        const cfg = world.moonlight, { size } = world, { bands } = flight;
        // The same drift as the cloud field and the lanterns.
        const wx = .34 + .82*bands.z, wz = -(.16 + .28*bands.y);
        // Breathe a little with the mids.
        const swell = .85 + .3*bands.y;
        this.shafts.forEach((s, i) => {
            s.age += dt;
            if (s.age >= s.life) this.place(s, flight);
            s.x = wrap(s.x + wx*dt);
            s.z = wrap(s.z + wz*dt);
            const fade = smoothstep(0, cfg.fade[0], s.age)*(1 - smoothstep(s.life - cfg.fade[1], s.life, s.age));
            const x = s.x + size*Math.round((flight.x - s.x)/size);
            const z = s.z + size*Math.round((flight.z - s.z)/size);
            const w = fade*swell;
            this.shaft.setXYZW(i, x, z, s.radius, w);
            this.pools[i].set(x, z, s.radius, w);
        });
        this.shaft.needsUpdate = true;
    }
}

export { PolyworldMoonlight };
