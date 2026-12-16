/*
    signals.js - the scene bench's stand-in for the audio analyzer, and its
    timing summary.

    A bench run must see the same music every time, or two runs (or a scene
    before and after a change) could not be timed or pixel-diffed against each
    other. FakeAudio is a pure function of the time it has been stepped to:
    six bands that swell and fall at their own rates, a beat every half second
    (120 BPM) and a spectrum that follows the bands. It answers the calls the
    scenes make on AudioAnalyzer.

    Copyright © 2021 Anthony Stellato
*/

const BANDS = 6;
const BINS = 1024;

class FakeAudio {
    constructor(bpm = 120) {
        this.t = 0;
        this.bpm = bpm;
        this.levels = new Float32Array(BANDS);
        this.spectrum = new Float32Array(BINS);
        this.packet = { onBeat: false, strength: 0, location: 0, band: 0 };
        this.nextBeat = 0.25;
        this.beatIndex = 0;
    }

    step(dt) {
        this.t += dt;
        const t = this.t;
        for (let i = 0; i < BANDS; i++) {
            const v = 0.45 + 0.3 * Math.sin(t * (0.6 + 0.37 * i) + i * 1.3) + 0.18 * Math.sin(t * (2.1 + 0.5 * i) + i);
            this.levels[i] = Math.min(1, Math.max(0, v));
        }
        const p = this.packet;
        p.onBeat = false;
        if (t >= this.nextBeat) {
            this.nextBeat += 60 / this.bpm;
            p.onBeat = true;
            p.strength = 0.55 + 0.45 * ((this.beatIndex * 7) % 5) / 4;
            p.location = ((this.beatIndex * 3) % 7) / 6;
            p.band = this.beatIndex % BANDS;
            this.beatIndex++;
        } else {
            p.strength *= Math.exp(-dt / 0.15);
        }
        for (let b = 0; b < BINS; b++) {
            const x = Math.log2(1 + b) / 10;
            const band = Math.min(BANDS - 1, Math.floor(x * BANDS));
            const ripple = 0.5 + 0.5 * Math.sin(b * 0.37 + t * 3.1);
            this.spectrum[b] = Math.max(0, Math.min(1, this.levels[band] * (0.75 + 0.25 * ripple) * (1 - 0.45 * x)));
        }
    }

    getAverage(i) { return this.levels[i] || 0; }
    getRelativeTotal() { let s = 0; for (const v of this.levels) s += v; return s / BANDS; }
    getSpectrum() { return this.spectrum; }
    getBpm() { return this.bpm; }
    getBeat() { return this.packet; }
}

/** Mean, median and tail of a list of timings, or null for none. */
function summarize(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    return { n: values.length, mean, median: at(0.5), p90: at(0.9), p99: at(0.99), max: sorted[sorted.length - 1] };
}

export { FakeAudio, summarize };
