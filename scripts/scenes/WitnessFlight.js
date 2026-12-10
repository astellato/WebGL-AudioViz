/*
    WitnessFlight.js - a flight through an endless lattice of identical cells.

    Every cell looks the same, so the position is only ever kept relative to
    the middle of the current one: the flight can go on for hours without
    losing precision. A cell is crossed either straight, or along a quarter
    ellipse that swings round the pillar at its corner into a new heading.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';

const WORLD_UP = new THREE.Vector3(0,1,0);
const HEADINGS = {
    north: new THREE.Vector3(0,0,-1), south: new THREE.Vector3(0,0,1),
    east: new THREE.Vector3(1,0,0), west: new THREE.Vector3(-1,0,0),
    up: new THREE.Vector3(0,1,0), down: new THREE.Vector3(0,-1,0),
};
const isVertical = name => name === 'up' || name === 'down';

class WitnessFlight {
    constructor({ cell, climbChance, random = Math.random }) {
        this.half = new THREE.Vector3(...cell).multiplyScalar(0.5);
        this.climbChance = climbChance;
        this.random = random;
        this.from = this.to = 'north';
        this.pending = null;
        this.traveled = 0;
        this.position = new THREE.Vector3(0,0,this.half.z);
        this.forward = HEADINGS.north.clone();
        this.up = WORLD_UP.clone();
        this.bank = 0;
    }

    get turning() { return this.from !== this.to; }

    /** True while the way ahead passes through a floor or a ceiling. */
    get climbing() {
        return [this.from,this.to,this.pending].some(isVertical);
    }

    reach(name) { return Math.abs(HEADINGS[name].dot(this.half)); }

    get length() {
        const a = this.reach(this.from), b = this.reach(this.to);
        return this.turning ? Math.PI/2*Math.sqrt((a*a+b*b)/2) : 2*a;
    }

    pick(names) { return names[Math.floor(this.random()*names.length)]; }

    /** Choose a new random heading, taken from the next cell on. Never straight on or back. */
    turn() {
        if (this.pending) return;
        const axis = HEADINGS[this.to];
        const sideways = Object.keys(HEADINGS).filter(name => Math.abs(HEADINGS[name].dot(axis)) < 0.5);
        const level = sideways.filter(name => !isVertical(name));
        const climbs = sideways.filter(isVertical);
        this.pending = this.pick(climbs.length && this.random() < this.climbChance ? climbs : level);
    }

    advance(distance, dt) {
        this.traveled += distance;
        while (this.traveled >= this.length) {
            this.traveled -= this.length;
            const climbed = isVertical(this.from) && isVertical(this.to);
            this.from = this.to;
            // A shaft is a passage between two storeys, not a place to stay.
            if (climbed) this.turn();
            this.to = this.pending || this.from;
            this.pending = null;
        }
        const t = this.traveled/this.length;
        const a = HEADINGS[this.from], b = HEADINGS[this.to];
        const inward = this.reach(this.from), outward = this.reach(this.to);
        this.bank = 0;
        if (this.turning) {
            const angle = t*Math.PI/2;
            this.position.copy(a).multiplyScalar(-inward*(1-Math.sin(angle)))
                .addScaledVector(b,outward*(1-Math.cos(angle)));
            this.forward.copy(a).multiplyScalar(inward*Math.cos(angle))
                .addScaledVector(b,outward*Math.sin(angle)).normalize();
            if (!isVertical(this.from) && !isVertical(this.to)) {
                this.bank = Math.sin(2*angle)*Math.sign(a.x*b.z-a.z*b.x);
            }
        } else {
            this.position.copy(a).multiplyScalar(inward*(2*t-1));
            this.forward.copy(a);
        }
        this.level(dt);
    }

    // Carry the up vector along with the heading, then ease it back upright.
    // In a shaft there is no upright, so it simply stays where it was.
    level(dt) {
        const tilt = 1-this.forward.y**2;
        this.up.addScaledVector(WORLD_UP,2.5*dt*tilt);
        // Upside down the pull cancels itself out: break the tie sideways.
        if (this.up.y < -0.9) this.up.x += 0.05*this.forward.z+0.02;
        if (this.up.y < -0.9) this.up.z -= 0.05*this.forward.x;
        this.up.addScaledVector(this.forward,-this.up.dot(this.forward));
        if (this.up.lengthSq() < 1e-6) this.up.set(this.forward.y,this.forward.z,this.forward.x);
        this.up.normalize();
    }
}

export { WitnessFlight };
