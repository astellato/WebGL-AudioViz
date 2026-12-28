/*
    WorldsEndMotion.js - where the camera is, how far the folds have travelled,
    and what the music did a moment ago. Pure numbers, no GPU.

    The camera circles the sphere and follows it, but mostly keeps it out of the
    middle of the picture: its place there drifts round the centre, and only
    visits it every so often. Now and then, when
    the music turns into something else or nothing has happened for a while, the
    gaze wanders off across the folds and the sphere slides toward the edge.

    The recent music is kept in a short history, one row per step. The shader
    reads it later the farther a fold is from the sphere, so sound runs
    outward along the surface.

    Copyright © 2021 Anthony Stellato
*/

import { MusicChangeDetector } from '../audio/MusicChangeDetector.js';
import { WorldsEndRings } from './WorldsEndRings.js';
import { AUDIO_LEVELS, WORLDS_END as end } from '../config.js';
import { clamp } from '../Utils.js';

const ease = (dt, seconds) => -Math.expm1(-dt/seconds);
const smooth = t => t*t*(3-2*t);

// History channels: the bands, then the beat.
const BEAT = AUDIO_LEVELS, CHANNELS = BEAT + 1;

/** How high the unfolded surface lies at a distance from the sphere's axis: a well, then a wide bowl. */
function surfaceHeight(r) {
    const { base, well, bowl } = end.surface;
    return base + well*(1-1/r) + bowl*r*r;
}

/**
 * The columns of folds round the sphere, arm by arm. Every arm has its own
 * edges, as neighbours part when the net comes undone.
 */
function buildArms(arms = end.arms) {
    const total = arms.reduce((sum, arm) => sum + arm.cells, 0);
    let start = 0;
    return arms.map(({ cells, period, stride, lift, flat = false }) => {
        const columns = [];
        for (let i = 0; i <= cells; i++) {
            const phase = (i%period)/period;
            columns.push({
                column: start+i,
                angle: 2*Math.PI*(start+i)/total,
                near: (start+i)%2,                                          // the net's own zigzag
                far: flat ? 0 : period/2*(1-Math.abs(2*phase-1)),           // the loose chevron's
                along: i/period,
            });
        }
        start += cells;
        return { columns, stride, lift };
    });
}

class WorldsEndMotion {
    constructor() {
        this.now = new Float32Array(CHANNELS);
        this.before = new Float32Array(CHANNELS);
        this.history = new Float32Array(CHANNELS*end.history.samples);
        this.head = this.owed = 0;
        this.energy = this.bass = 0;
        this.flow = 0;              // rings travelled outward, within one repeat of the pattern
        this.rings = new WorldsEndRings();
        this.time = 0;
        this.yaw = end.camera.yaw;
        this.change = new MusicChangeDetector(end.change);
        this.glanceTime = Infinity;
        this.sinceGlance = 0;
        this.glanceSide = 1;
        this.position = [0, 0, 0];
        this.frame = [0, 0];        // the sphere's place in the picture, -1 to 1 each way
        this.roll = 0;
        this.look();
    }

    /** The newest moment in the history, in rows and counting the part of a step not stored yet. */
    get newest() { return this.head + this.owed; }

    /** How far through its visit to the middle the sphere is; at or under 0 when it is not on one. */
    get visit() {
        const { everySeconds, seconds } = end.centre;
        return 1 - (everySeconds - this.time%everySeconds)/seconds;
    }

    get glancing() { return this.glanceTime < end.glance.seconds; }

    advance(audio, beat, dt) {
        this.before.set(this.now);
        this.listen(audio, beat, dt);
        this.remember(dt);

        const { flow, camera } = end;
        this.time += dt;
        const flowed = this.flow + dt*(flow.idle + flow.energy*this.energy);
        for (let born = Math.floor(this.flow); born < Math.floor(flowed); born++) this.rings.shift();
        this.flow = flowed % flow.repeat;
        this.rings.advance(audio, this.flow%1, dt);
        this.yaw = (this.yaw + dt*(camera.orbit + camera.orbitEnergy*this.energy)) % (2*Math.PI);
        this.glance(this.change.update(audio, dt), dt);
        this.look();
    }

    listen(audio, beat, dt) {
        const { attackSeconds, releaseSeconds, beatSeconds, energySeconds, bassSeconds } = end.drive;
        const { now } = this;
        for (let i = 0; i < AUDIO_LEVELS; i++) {
            const level = clamp(audio.getAverage(i), 0, 1);
            now[i] += (level-now[i])*ease(dt, level > now[i] ? attackSeconds : releaseSeconds);
        }
        now[BEAT] *= Math.exp(-dt/beatSeconds);
        if (beat.onBeat) now[BEAT] = Math.max(now[BEAT], .4 + .6*clamp(beat.strength, 0, 1));
        this.energy += (clamp(audio.getRelativeTotal(), 0, 1)-this.energy)*ease(dt, energySeconds);
        this.bass += ((now[0]+now[1])/2-this.bass)*ease(dt, bassSeconds);
    }

    // Stored at a fixed rate, so sound crosses the folds alike at any frame rate.
    remember(dt) {
        const { rate, samples } = end.history;
        const before = this.owed;
        this.owed += dt*rate;
        const due = Math.floor(this.owed), span = this.owed-before;
        for (let n = 1; n <= due; n++) {
            const t = (n-before)/span;
            this.head = (this.head+1)%samples;
            for (let c = 0; c < CHANNELS; c++) {
                this.history[this.head*CHANNELS+c] = this.before[c] + (this.now[c]-this.before[c])*t;
            }
        }
        this.owed -= due;
    }

    glance(changed, dt) {
        const { seconds, restSeconds, everySeconds } = end.glance;
        this.glanceTime += dt;
        if (this.glancing) return;
        this.sinceGlance += dt;
        if (this.sinceGlance < (changed ? restSeconds : everySeconds)) return;
        if (this.visit > -seconds/end.centre.seconds) return;       // not on the way to the middle
        this.glanceTime = this.sinceGlance = 0;
        this.glanceSide = this.frame[0] < 0 ? -1 : 1;
    }

    look() {
        const { camera, frame, glance } = end, t = this.time;
        // Two slow swings each, whose periods never line up.
        const swing = (a, b) => .6*Math.sin(t*a) + .4*Math.sin(t*b + 1.7);
        const pitch = camera.pitch + camera.pitchSwing*swing(.061, .097);
        const distance = camera.distance + camera.distanceSwing*swing(.043, .071);
        const { yaw } = this;
        const across = Math.cos(pitch)*distance;
        this.position = [Math.sin(yaw)*across, Math.sin(pitch)*distance, Math.cos(yaw)*across];
        this.roll = camera.roll*swing(.037, .059);

        const round = frame.from + frame.pace*t, visit = clamp(this.visit, 0, 1);
        const out = 1 - smooth(Math.min(1, 3*Math.min(visit, 1-visit)));
        const reach = out*(1 + frame.sway*swing(.083, .131));
        const p = clamp(this.glanceTime/glance.seconds, 0, 1);
        const slide = glance.slide*this.glanceSide*smooth(Math.min(1, 3*Math.min(p, 1-p)));
        this.frame = [
            frame.reach[0]*reach*Math.cos(round) + slide,
            frame.reach[1]*reach*Math.sin(round) + out*frame.high,
        ];
    }
}

export { WorldsEndMotion, buildArms, surfaceHeight, CHANNELS };
