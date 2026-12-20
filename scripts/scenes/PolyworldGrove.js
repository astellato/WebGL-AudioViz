/*
    PolyworldGrove.js - pines on inland triangles. Each grows from its triangle's centre once the mids pass its own
    threshold, the way a cloud triangle grows from its centre.

    Copyright © 2021 Anthony Stellato
*/

import { POLYWORLD as world } from '../config.js';
import { groveVertex } from '../shaders/PolyworldExtras.js';
import { sample } from './PolyworldMap.js';
import { extrasMaterial, flatGeometry, instanceAttribute, instancedMesh, seeded, ease } from './PolyworldExtras.js';

const tau = 2 * Math.PI;

function ring(n, radius, y, turn = 0) {
    return Array.from({ length: n }, (_, i) => {
        const a = turn + tau*i/n;
        return [radius*Math.cos(a), y, radius*Math.sin(a)];
    });
}

// A cone of n sides with no floor.
function cone(n, radius, y0, y1) {
    const base = ring(n, radius, y0);
    return base.map((p, i) => [p, base[(i+1) % n], [0, y1, 0]]);
}

function pine() {
    return [...cone(3, .5, .1, 1.05), ...cone(3, .36, .6, 1.7)];
}

// Pick faces once, in map order, so a run always grows the same forest.
function plant(map, inland, chance, seed) {
    const random = seeded(seed), picks = [];
    for (const cell of map.cells) {
        for (const face of [cell.top, cell.bottom]) {
            if (!face.land) continue;
            const coast = sample(face.x, face.z).coast;
            if (coast > inland && random() < chance) picks.push({ face, coast, random: [random(), random(), random()] });
        }
    }
    return picks;
}

class PolyworldGrove {
    constructor(map, uniforms, defines) {
        const cfg = world.grove;
        this.growth = { value: 0 };
        this.pulse = { value: 0 };
        const material = extrasMaterial(uniforms, groveVertex, defines,
            { uGrowth: this.growth, uPulse: this.pulse });
        const picks = plant(map, cfg.inland, cfg.trees, 5);
        const geometry = flatGeometry(pine());
        const center = instanceAttribute(geometry, 'aCenter', picks.length, 3);
        const coast = instanceAttribute(geometry, 'aCoast', picks.length, 1);
        const seed = instanceAttribute(geometry, 'aSeed', picks.length, 3);
        picks.forEach(({ face, coast: c, random: [a, b, r] }, i) => {
            // Hills fill in first; the flats wait for louder passages.
            const hill = Math.min(1, Math.max(0, (c - .1)/4.9));
            center.setXYZ(i, face.x, face.z, face.y);
            coast.setX(i, c);
            seed.setXYZ(i, Math.min(.95, Math.max(.05, .15 + .75*a - .2*hill)), b*tau, .7 + .6*r);
        });
        this.meshes = [instancedMesh(geometry, material, picks.length)];
    }

    update(flight, audio, beat, dt) {
        const cfg = world.grove;
        this.growth.value += (flight.bands.y - this.growth.value)*ease(dt, cfg.growSeconds);
        this.pulse.value = beat.onBeat ? Math.max(this.pulse.value, beat.strength)
            : this.pulse.value*Math.exp(-dt/cfg.pulseSeconds);
    }
}

export { PolyworldGrove };
