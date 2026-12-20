/*
    PolyworldFlight.js - continuous flight, wind and expanding wave fronts.
    Keep the flight and every beat in map space, even across a wrap or turn.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { MusicChangeDetector } from '../audio/MusicChangeDetector.js';
import { POLYWORLD as world } from '../config.js';

const wrap = n => (n + world.size) % world.size;
const ease = (dt, seconds) => -Math.expm1(-dt / seconds);

class PolyworldFlight {
    constructor() {
        this.change = new MusicChangeDetector(world.change);
        this.x = world.start.x;
        this.z = world.start.z;
        this.angle = this.course = this.heading = world.start.heading;
        this.turn = this.bank = this.time = this.flow = 0;
        this.speed = world.idleSpeed;
        this.bands = new THREE.Vector3();
        this.wind = new THREE.Vector2();
        this.nextWave = 0;
        this.nextWaveTime = 0;
        const capacity = Math.ceil(world.rippleSeconds / world.rippleInterval);
        this.waves = Array.from({ length: capacity }, () => new THREE.Vector4(0,0,0,0));
    }

    advance(audio, beat, dt) {
        this.time += dt;
        const { bands, wind } = this;
        const oldSpeed = this.speed, oldBass = bands.x, oldAngle = this.angle;
        const mix = ease(dt,.23);
        bands.x += ((audio.getAverage(0)+audio.getAverage(1))*.5 - bands.x)*mix;
        bands.y += ((audio.getAverage(2)+audio.getAverage(3))*.5 - bands.y)*mix;
        bands.z += ((audio.getAverage(4)+audio.getAverage(5))*.5 - bands.z)*mix;
        const energy = .72*audio.getRelativeTotal() + .28*(oldBass+bands.x)/2;
        const target = world.idleSpeed + (world.peakSpeed-world.idleSpeed)*energy;
        this.speed += (target-this.speed)*ease(dt,world.speedSeconds);
        // All shader frequencies are multiples of .01 radians per unit.
        this.flow = (this.flow + dt*(.65 + 1.5*bands.y)) % (200*Math.PI);
        wind.x = wrap(wind.x + dt*(.34 + .82*bands.z));
        wind.y = wrap(wind.y - dt*(.16 + .28*bands.y));

        // Steer toward the range gaining ground, even while the outgoing
        // section is still louder. The cooldown leaves time to level out.
        if (this.change.update(audio,dt)) {
            const { fast, slow } = this.change;
            const bassRise = fast[0]+fast[1]-slow[0]-slow[1];
            const trebleRise = fast[4]+fast[5]-slow[4]-slow[5];
            this.turn = (bassRise > trebleRise ? 1 : -1)*world.turnAngle;
            this.turnTime = 0;
        }
        if (this.turn) {
            this.turnTime += dt;
            const t = Math.min(1,this.turnTime/world.turnSeconds);
            this.bank = this.turn*Math.sin(Math.PI*t);
            this.heading = this.course + this.turn*t*t*(3-2*t);
            if (t === 1) {
                this.course = this.heading;
                this.turn = 0;
            }
        }
        this.angle = this.heading + .24*Math.sin(this.time*.14);
        // Integrate at mid-frame so slower displays don't travel farther
        // during a swell or cut across the inside of a bend.
        const angle = (oldAngle+this.angle)/2;
        const distance = (oldSpeed+this.speed)*dt/2;
        this.x = wrap(this.x + Math.sin(angle)*distance);
        this.z = wrap(this.z - Math.cos(angle)*distance);

        // xy = origin, z = age, w = amplitude. Skip closely spaced beats
        // without interrupting a crest already crossing the landscape.
        for (const wave of this.waves) {
            if (!wave.w) continue;
            wave.z += dt;
            if (wave.z >= world.rippleSeconds) wave.w = 0;
        }
        if (beat.onBeat && this.time >= this.nextWaveTime) {
            this.nextWaveTime = this.time + world.rippleInterval;
            // Start with an already expanded arc. Bass and treble sweep in
            // from opposite sides, with no delay for the unseen journey.
            const bearing = this.angle + (beat.location - .5)*world.rippleFan;
            this.waves[this.nextWave].set(this.x - Math.sin(bearing)*world.rippleRadius,
                this.z + Math.cos(bearing)*world.rippleRadius, 0, .46 + .54*beat.strength);
            this.nextWave = (this.nextWave+1) % this.waves.length;
        }
    }
}

export { PolyworldFlight };
