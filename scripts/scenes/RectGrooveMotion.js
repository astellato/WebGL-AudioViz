/*
    RectGrooveMotion.js - a lattice of boxes the music sizes, stretches and slides.
    Pure numbers, no GPU: the scene copies the results into instance attributes.

    Every box is a cube of the lattice until the music pulls it out along its
    own axis into a bar. Which axis follows from the parity of its place, the
    way rods pack in three directions: every line of x bars has a channel that
    no y or z bar ever enters, so nothing can collide however far it stretches.
    The boxes on one line share its length between them, so when one grows its
    neighbours slide and shrink. The places no channel crosses hold anchors,
    which stay cubes.

    There is no clock in here. What moves is the recent music itself, held in a
    short history and heard later the farther a box is from the middle, so in
    silence the lattice comes to rest.

    Copyright © 2021 Anthony Stellato
*/

import { MusicChangeDetector } from '../audio/MusicChangeDetector.js';
import { AUDIO_LEVELS, RECT_GROOVE as groove } from '../config.js';
import { clamp } from '../Utils.js';

const mix = (a, b, t) => a + (b-a)*t;
const ease = (dt, seconds) => -Math.expm1(-dt / seconds);
const smooth = t => t*t*(3-2*t);

// History channels: the band drives, then how far each axis is stretched, then the beat.
const STRETCH = AUDIO_LEVELS, BEAT = STRETCH + 3, CHANNELS = BEAT + 1;

/** The lines of bars and the anchors between them, for a lattice of size^3 boxes. */
function buildLattice(size) {
    const middle = (size-1)/2;
    const cells = [], lines = new Map(), anchors = [];
    for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) for (let z = 0; z < size; z++) {
        const place = [x, y, z], id = cells.length;
        cells.push(place.map(n => n - middle));
        // A bar runs along the axis whose next is even and whose next but one is odd.
        const axis = [0, 1, 2].find(a => place[(a+1)%3]%2 === 0 && place[(a+2)%3]%2 === 1);
        if (axis === undefined) { anchors.push(id); continue; }
        const key = `${axis},${place[(axis+1)%3]},${place[(axis+2)%3]}`;
        if (!lines.has(key)) {
            const u = place[(axis+1)%3] - middle, v = place[(axis+2)%3] - middle;
            lines.set(key, { axis, distance: Math.hypot(u, v), ids: [] });
        }
        lines.get(key).ids.push(id);    // visited in order along every axis
    }
    return { cells, lines: [...lines.values()], anchors };
}

class RectGrooveMotion {
    constructor() {
        const { size, history, change } = groove;
        this.lattice = buildLattice(size);
        const count = this.count = this.lattice.cells.length;
        this.centers = new Float32Array(3*count);
        this.halves = new Float32Array(3*count);
        this.glow = new Float32Array(count);
        this.weights = new Float32Array(size);
        this.levels = new Float32Array(size);

        // What each box listens to: treble at the top, bass at the bottom.
        this.places = this.lattice.cells.map(([x, y, z]) => {
            const band = (y/(size-1) + .5)*(AUDIO_LEVELS-1);
            const low = Math.min(AUDIO_LEVELS-2, Math.floor(band));
            return { low, blend: band-low, delay: Math.hypot(x, y, z)*history.secondsPerCell };
        });

        this.change = new MusicChangeDetector(change);
        this.now = new Float32Array(CHANNELS);
        this.before = new Float32Array(CHANNELS);
        this.past = new Float32Array(CHANNELS*history.samples);
        this.head = this.owed = 0;
        this.settled = new Float32Array(AUDIO_LEVELS);
        this.kick = new Float32Array(3);
        this.energy = this.low = this.high = this.presence = 0;
        this.sway = this.nod = this.punch = 0;
        this.corner = this.yaw = this.turnFrom = 0;
        this.turnTime = groove.turnSeconds;
        this.turnSign = 1;
        this.place();
    }

    advance(audio, beat, dt) {
        this.before.set(this.now);
        this.listen(audio, beat, dt);
        this.remember(dt);
        this.steer(audio, dt);
        this.place();
    }

    listen(audio, beat, dt) {
        const { now, settled, kick } = this;
        const { drive, stretch } = groove;
        for (let i = 0; i < AUDIO_LEVELS; i++) {
            const level = audio.getAverage(i);
            settled[i] += (level-settled[i])*ease(dt, drive.settleSeconds);
            // Mostly the change against the last few seconds: a level that only
            // holds steady, however loud, would leave the lattice standing still.
            const heard = clamp(drive.level*level + drive.contrast*(level-settled[i]), 0, 1);
            now[i] += (heard-now[i])*ease(dt, heard > now[i] ? drive.attackSeconds : drive.releaseSeconds);
        }

        // Loud and quiet are relative to the range this music has lately covered.
        const total = audio.getRelativeTotal();
        this.energy += (total-this.energy)*ease(dt, stretch.energySeconds);
        const { energy } = this, drift = ease(dt, stretch.rangeSeconds);
        this.low = Math.min(energy, mix(this.low, energy, drift));
        this.high = Math.max(energy, mix(this.high, energy, drift));
        const range = Math.max(stretch.minRange, this.high-this.low);
        const standing = clamp(.5 + (energy-(this.low+this.high)/2)/range, 0, 1);
        this.presence = smooth(clamp(energy/stretch.presentAt, 0, 1));

        now[BEAT] *= Math.exp(-dt/drive.beatSeconds);
        for (let a = 0; a < 3; a++) kick[a] *= Math.exp(-dt/stretch.kickSeconds);
        if (beat.onBeat) {
            const strength = .45 + .55*beat.strength;
            now[BEAT] = Math.max(now[BEAT], strength);
            // Low, middle and high onsets each pull on their own axis hardest.
            const axis = Math.min(2, Math.floor(beat.location*3));
            for (let a = 0; a < 3; a++) kick[a] = Math.max(kick[a], strength*(a === axis ? 1 : stretch.spill));
        }
        for (let a = 0; a < 3; a++) {
            const own = (now[2*a]+now[2*a+1])/2;
            const target = this.presence*clamp(
                stretch.standing*standing + stretch.own*own + stretch.kick*kick[a] - stretch.hold, 0, 1);
            const c = STRETCH+a;
            now[c] += (target-now[c])*ease(dt, target > now[c] ? stretch.attackSeconds : stretch.releaseSeconds);
        }
    }

    // Store at a fixed rate, so a wave crosses the lattice alike at any frame rate.
    remember(dt) {
        const { rate, samples } = groove.history;
        const before = this.owed;
        this.owed += dt*rate;
        const due = Math.floor(this.owed), span = this.owed-before;
        for (let n = 1; n <= due; n++) {
            const t = (n-before)/span;
            this.head = (this.head+1)%samples;
            for (let c = 0; c < CHANNELS; c++) {
                this.past[this.head*CHANNELS+c] = mix(this.before[c], this.now[c], t);
            }
        }
        this.owed -= due;
    }

    /** A channel as it was `seconds` ago. */
    heard(channel, seconds) {
        const { rate, samples } = groove.history;
        const back = seconds*rate - this.owed;     // from the newest stored sample
        if (back <= 0) return mix(this.now[channel], this.past[this.head*CHANNELS+channel],
            this.owed ? seconds*rate/this.owed : 1);
        const whole = Math.min(samples-2, Math.floor(back));
        const at = k => this.past[((this.head-k+samples)%samples)*CHANNELS+channel];
        return mix(at(whole), at(whole+1), Math.min(1, back-whole));
    }

    // Lean toward whichever end of the spectrum leads, and swing round to the
    // next corner when the music turns into something else.
    steer(audio, dt) {
        const { now } = this, { sway, nod, leanSeconds, turnSeconds } = groove;
        const lean = ease(dt, leanSeconds);
        this.sway += (sway*(now[4]+now[5]-now[0]-now[1]) - this.sway)*lean;
        this.nod += (nod*(now[2]+now[3]-.8*this.presence) - this.nod)*lean;
        this.punch += (now[BEAT]-this.punch)*ease(dt, .05);
        if (this.change.update(audio, dt) && this.turnTime >= turnSeconds) {
            const { fast, slow } = this.change;
            const rise = fast[0]+fast[1]-slow[0]-slow[1] - (fast[4]+fast[5]-slow[4]-slow[5]);
            this.turnSign = rise > 0 ? 1 : -1;
            this.turnFrom = this.corner;
            this.turnTime = 0;
        }
        if (this.turnTime < turnSeconds) {
            this.turnTime = Math.min(turnSeconds, this.turnTime+dt);
            this.corner = this.turnFrom + this.turnSign*Math.PI/2*smooth(this.turnTime/turnSeconds);
            if (this.turnTime === turnSeconds) this.corner %= 2*Math.PI;
        }
        this.yaw = this.corner + this.sway;
    }

    drive({ low, blend, delay }) {
        return mix(this.heard(low, delay), this.heard(low+1, delay), blend);
    }

    place() {
        const { cells, lines, anchors } = this.lattice;
        const { centers, halves, glow, weights, levels, presence, places } = this;
        const { size, cube, bar, history } = groove;
        const cubeSize = level => mix(cube.rest, mix(cube.min, cube.max, level), presence);

        for (const { axis, distance, ids } of lines) {
            const g = smooth(this.heard(STRETCH+axis, distance*history.secondsPerCell));
            let sum = 0, loud = 0;
            for (let i = 0; i < size; i++) {
                const level = levels[i] = this.drive(places[ids[i]]);
                loud += level/size;
                sum += weights[i] = mix(1, bar.share + level**3, g);
            }
            // Share out the line; loud lines reach out past the cube's faces.
            const length = size + bar.reach*g*loud;
            let edge = -length/2;
            for (let i = 0; i < size; i++) {
                const id = ids[i], slot = length*weights[i]/sum;
                const side = cubeSize(levels[i]);
                const long = Math.min(mix(side, slot-bar.gap, g), slot-bar.minGap);
                const thick = mix(side, mix(bar.thin, bar.thick, levels[i]), g);
                for (let a = 0; a < 3; a++) {
                    centers[3*id+a] = a === axis ? edge+slot/2 : cells[id][a];
                    halves[3*id+a] = Math.max(0, a === axis ? long : thick)/2;
                }
                edge += slot;
                glow[id] = this.shine(places[id].delay, levels[i]);
            }
        }

        const spread = (this.now[STRETCH]+this.now[STRETCH+1]+this.now[STRETCH+2])/3;
        for (const id of anchors) {
            const level = this.drive(places[id]);
            const side = cubeSize(level)*mix(1, cube.anchor, smooth(spread));
            for (let a = 0; a < 3; a++) {
                centers[3*id+a] = cells[id][a];
                halves[3*id+a] = side/2;
            }
            glow[id] = this.shine(places[id].delay, level);
        }
    }

    shine(delay, level) {
        return clamp(.45*level + .8*this.heard(BEAT, delay), 0, 1);
    }
}

export { RectGrooveMotion, buildLattice };
