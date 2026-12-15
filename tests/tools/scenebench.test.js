import { describe, it, expect } from 'vitest';
import { FakeAudio, summarize } from '../../tools/scenebench/signals.js';

describe('the scene bench\'s fake audio', () => {
    it('plays the same music on every run', () => {
        const a = new FakeAudio(), b = new FakeAudio();
        for (let i = 0; i < 600; i++) {
            a.step(1 / 60);
            b.step(1 / 60);
        }
        expect(Array.from(a.levels)).toEqual(Array.from(b.levels));
        expect(Array.from(a.spectrum)).toEqual(Array.from(b.spectrum));
        expect(a.getBeat()).toEqual(b.getBeat());
    });

    it('keeps the levels and the spectrum in 0..1 and beats twice a second at 120 BPM', () => {
        const audio = new FakeAudio();
        let beats = 0;
        for (let i = 0; i < 600; i++) {
            audio.step(1 / 60);
            if (audio.getBeat().onBeat) beats++;
            for (let band = 0; band < 6; band++) {
                expect(audio.getAverage(band)).toBeGreaterThanOrEqual(0);
                expect(audio.getAverage(band)).toBeLessThanOrEqual(1);
            }
            expect(Math.min(...audio.getSpectrum())).toBeGreaterThanOrEqual(0);
            expect(Math.max(...audio.getSpectrum())).toBeLessThanOrEqual(1);
        }
        expect(beats).toBe(20);
        expect(audio.getBpm()).toBe(120);
        expect(audio.getRelativeTotal()).toBeGreaterThan(0);
    });
});

describe('summarize', () => {
    it('gives the mean, median and tail of a run', () => {
        const values = Array.from({ length: 100 }, (_, i) => i + 1);
        expect(summarize(values)).toEqual({ n: 100, mean: 50.5, median: 51, p90: 91, p99: 100, max: 100 });
        expect(summarize([])).toBe(null);
    });
});
