/*
    WorldsEndRings.js - turns every ring of the net round the sphere at the pace
    of its own band of frequencies: bass at the sphere, treble far out.

    The rings are tied together, so they cannot simply spin: the net would wind
    up without end. Each is pulled along by its neighbours and, more gently, by
    the turning of the net as a whole. A ring whose band sounds runs ahead and
    drags the net askew, and as the band falls quiet it is drawn back in line.

    Pure numbers, no GPU.

    Copyright © 2021 Anthony Stellato
*/

import { AUDIO_LEVELS, WORLDS_END as end } from '../config.js';
import { clamp } from '../Utils.js';

const ease = (dt, seconds) => -Math.expm1(-dt/seconds);

class WorldsEndRings {
    constructor(count = end.rings + 1) {
        this.count = count;
        this.whole = 0;                             // how far the net has turned, radians
        this.ahead = new Float64Array(count);       // each ring beyond that
        this.angles = new Float32Array(count);      // the two together, for the shader
        this.heard = new Float32Array(count);
        this.usual = new Float32Array(count);
        this.pace = new Float64Array(count);
        this.carry = new Float64Array(count);
    }

    /** A ring's own band: from the spectrum where there is one, else between the main levels. */
    level(audio, spectrum, place) {
        if (!spectrum?.length) {
            const at = place*(AUDIO_LEVELS-1), low = Math.min(AUDIO_LEVELS-2, Math.floor(at));
            return audio.getAverage(low) + (audio.getAverage(low+1)-audio.getAverage(low))*(at-low);
        }
        // Equal musical steps from ring to ring, as shares of the spectrum's length.
        const { from, to } = end.turn.spectrum;
        const at = Math.min(spectrum.length-2, spectrum.length*from*(to/from)**place), low = Math.floor(at);
        return spectrum[low] + (spectrum[low+1]-spectrum[low])*(at-low);
    }

    /** `flow`: how far the rings have moved out, in rings, since the last one was born. */
    advance(audio, flow, dt) {
        const { count, ahead, heard, usual, pace, carry } = this;
        const { idle, level, surge, contrast, attackSeconds, releaseSeconds, usualSeconds, rings, tie, home } = end.turn;
        const spectrum = audio.getSpectrum?.();
        let mean = 0;
        for (let i = 0; i < count; i++) {
            const place = clamp((i+flow-rings[0])/(rings[1]-rings[0]), 0, 1);
            const now = clamp(this.level(audio, spectrum, place) || 0, 0, 1);
            heard[i] += (now-heard[i])*ease(dt, now > heard[i] ? attackSeconds : releaseSeconds);
            usual[i] += (heard[i]-usual[i])*ease(dt, usualSeconds);
            // Loud music fills every band and would turn the net as one piece, so
            // most of the pace is how a band stands against what is usual for it.
            // It levels off, so music full of contrast cannot tear the net.
            const steady = idle + level*heard[i];
            pace[i] = steady + surge*Math.tanh(contrast*(heard[i]-usual[i]));
            mean += steady/count;       // so the net as a whole never turns back
        }
        this.whole = (this.whole + mean*dt) % (2*Math.PI);

        // Implicit, so a long frame cannot set the net swinging: solves
        // (1 + home*dt - tie*dt*laplacian) next = ahead + (pace-mean)*dt.
        const t = tie*dt;
        for (let i = 0; i < count; i++) {
            const ties = (i > 0) + (i < count-1);
            const under = i ? carry[i-1] : 0, before = i ? ahead[i-1] : 0;
            const pivot = 1 + home*dt + ties*t - t*under;
            carry[i] = t/pivot;
            ahead[i] = (ahead[i] + (pace[i]-mean)*dt + (i ? t*before : 0))/pivot;
        }
        for (let i = count-2; i >= 0; i--) ahead[i] += carry[i]*ahead[i+1];
        this.settle();
    }

    /** A ring is born at the sphere: the others move out a place and keep their angle. */
    shift() {
        for (const kept of [this.ahead, this.heard, this.usual]) kept.copyWithin(1, 0, this.count-1);
        this.settle();
    }

    settle() {
        for (let i = 0; i < this.count; i++) this.angles[i] = this.whole + this.ahead[i];
    }
}

export { WorldsEndRings };
