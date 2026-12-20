/*
    PolyworldFlock.js - a loose flock flying with the camera, above the
    clouds. It starts each turn a moment before the camera does, so the
    flight reads as following it, and flaps once per estimated beat.

    Copyright © 2021 Anthony Stellato
*/

import { POLYWORLD as world } from '../config.js';
import { flockVertex } from '../shaders/PolyworldExtras.js';
import { extrasMaterial, flatGeometry, instanceAttribute, instancedMesh, seeded, ease } from './PolyworldExtras.js';

const tau = 2 * Math.PI;

// Fold a tempo into a comfortable wingbeat: one flap per beat, or per two.
function wingbeat(bpm) {
    let rate = bpm > 0 ? bpm / 60 : 1.9;
    while (rate > 3.2) rate /= 2;
    while (rate < 1.3) rate *= 2;
    return rate;
}

// The heading the flight will have `lead` seconds from now.
function leadHeading(flight, lead) {
    if (!flight.turn) return flight.angle;
    const t = Math.min(1, (flight.turnTime + lead) / world.turnSeconds);
    return flight.course + flight.turn*t*t*(3-2*t) + .24*Math.sin((flight.time + lead)*.14);
}

class PolyworldFlock {
    constructor(uniforms, defines) {
        const { count, size: s } = world.flock;
        // A gull: a slim body and wings bent at the wrist, swept back to the tips.
        const triangles = [
            [[0,0,-.36],[-.05,0,.3],[.05,0,.3]],
            [[0,.01,-.12],[0,.01,.1],[-.32,.03,-.06]],
            [[0,.01,.1],[-.32,.03,-.06],[-.3,.03,.08]],
            [[-.32,.03,-.06],[-.3,.03,.08],[-.7,0,.22]],
            [[0,.01,-.12],[0,.01,.1],[.32,.03,-.06]],
            [[0,.01,.1],[.32,.03,-.06],[.3,.03,.08]],
            [[.32,.03,-.06],[.3,.03,.08],[.7,0,.22]],
        ].map(t => t.map(p => p.map(v => v*s)));
        const wing = triangles.flatMap(t => t.map(([x]) => x/(.7*s)));
        const geometry = flatGeometry(triangles, { wing });
        this.position = instanceAttribute(geometry, 'aPosition', count, 3);
        this.pose = instanceAttribute(geometry, 'aPose', count, 3);
        this.flap = { value: 0 };
        this.flapAmount = { value: .5 };
        const material = extrasMaterial(uniforms, flockVertex, defines,
            { uFlap: this.flap, uFlapAmount: this.flapAmount });
        this.meshes = [instancedMesh(geometry, material, count)];

        const random = seeded(3);
        this.birds = Array.from({ length: count }, () => {
            const lateral = random()*2 - 1;
            return {
                // A rough V: the outer birds trail behind.
                home: [lateral, random()*1.2 - .6 + .8*Math.abs(lateral), random()*2 - 1],
                offset: [0,0,0], velocity: [0,0,0],
                phase: (random() - .5)*.9, drift: random()*tau,
            };
        });
        this.angle = null;
        this.time = 0;
    }

    update(flight, audio, beat, dt, camera) {
        const cfg = world.flock;
        this.time += dt;
        const target = leadHeading(flight, cfg.lead);
        this.angle = this.angle === null ? target : this.angle + (target - this.angle)*ease(dt,.3);
        const a = this.angle, time = this.time;
        const forward = [Math.sin(a), -Math.cos(a)], right = [Math.cos(a), Math.sin(a)];
        const side = 1.2*Math.sin(time*.21);
        const cx = camera.position.x + forward[0]*cfg.ahead + right[0]*side;
        const cz = camera.position.z + forward[1]*cfg.ahead + right[1]*side;
        const cy = camera.position.y - cfg.drop + .5*Math.sin(time*.37);
        const loose = .8 + .5*flight.bands.y;

        this.flap.value = (this.flap.value + dt*wingbeat(audio.getBpm?.() ?? 0)) % 1000;
        const energy = audio.getRelativeTotal?.() ?? 0;
        this.flapAmount.value += (.25 + .75*energy - this.flapAmount.value)*ease(dt,.4);

        const scatter = beat.onBeat && beat.strength >= cfg.scatterStrength;
        const step = Math.min(dt, 1/20);
        this.birds.forEach((bird, i) => {
            const { home, offset, velocity } = bird;
            const [l, b, u] = home;
            if (scatter) {
                const length = Math.hypot(l, b, u) || 1;
                const kick = cfg.kick*beat.strength/length;
                velocity[0] += l*kick; velocity[1] += u*kick*.5; velocity[2] += b*kick;
            }
            for (let k = 0; k < 3; k++) {
                velocity[k] -= (cfg.spring*offset[k] + cfg.damping*velocity[k])*step;
                offset[k] += velocity[k]*step;
            }
            const sway = Math.sin(time*.3 + bird.drift);
            const across = (l*cfg.spread[0] + .4*sway)*loose + offset[0];
            const behind = (b*cfg.spread[1] + .3*Math.cos(time*.23 + bird.drift))*loose + offset[2];
            this.position.setXYZ(i,
                cx + right[0]*across - forward[0]*behind,
                cy + u*cfg.spread[2] + offset[1],
                cz + right[1]*across - forward[1]*behind);
            this.pose.setXYZ(i, a + .08*sway + .05*offset[0], -.6*flight.bank - .15*sway, bird.phase);
        });
        this.position.needsUpdate = this.pose.needsUpdate = true;
    }
}

export { PolyworldFlock, wingbeat, leadHeading };
