/*
    MusicChangeDetector.js - notices when the music turns into something else:
    a drop, a breakdown, a new section. A beat is not enough.

    Compares where the band levels sit now (a fast average) with where they have
    been settled (a slow one). When the two spectra part far enough it fires
    once, then takes the new section as the baseline.

    Copyright © 2021 Anthony Stellato
*/

class MusicChangeDetector {
    constructor({ bands, fastSeconds, slowSeconds, threshold, cooldownSeconds }) {
        this.fastSeconds = fastSeconds;
        this.slowSeconds = slowSeconds;
        this.threshold = threshold;
        this.cooldownSeconds = cooldownSeconds;
        this.fast = new Float32Array(bands);
        this.slow = new Float32Array(bands);
        this.novelty = 0;
        this.sinceChange = 0;
        this.settling = cooldownSeconds;
    }

    /** @returns {boolean} true on the one frame a big change is noticed */
    update(audio, dt) {
        const bands = this.fast.length;
        const fastMix = 1-Math.exp(-dt/this.fastSeconds);
        const slowMix = 1-Math.exp(-dt/this.slowSeconds);
        let sum = 0;
        for (let i = 0; i < bands; i++) {
            const level = audio.getAverage(i);
            this.fast[i] += (level-this.fast[i])*fastMix;
            // While things settle (the analyzer at first, a new section later), take them as the baseline.
            if (this.settling > 0) this.slow[i] = this.fast[i];
            else this.slow[i] += (level-this.slow[i])*slowMix;
            sum += (this.fast[i]-this.slow[i])**2;
        }
        this.settling -= dt;
        this.novelty = Math.sqrt(sum/bands);
        this.sinceChange += dt;
        if (this.novelty < this.threshold || this.sinceChange < this.cooldownSeconds) return false;
        // The new section has only just begun: follow it until it has settled.
        this.settling = 4*this.fastSeconds;
        this.sinceChange = 0;
        return true;
    }
}

export { MusicChangeDetector };
