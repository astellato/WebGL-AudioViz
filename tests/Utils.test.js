import { describe, it, expect, vi, afterEach } from 'vitest';
import { hasWebGL2, hasMicrophone, hasTabAudioCapture, isAndroid, resolveTuning } from '../scripts/Utils.js';

afterEach(() => vi.unstubAllGlobals());

it('is false when WebGL2 is unavailable', () => {
  expect(hasWebGL2(() => ({ getContext: () => null }))).toBe(false);
});

it('is true when a WebGL2 context is available', () => {
  expect(hasWebGL2(() => ({ getContext: () => ({}) }))).toBe(true);
});

const CHROME_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FIREFOX_UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

it('detects Android', () => {
  vi.stubGlobal('navigator', { userAgent: ANDROID_UA });
  expect(isAndroid()).toBe(true);

  vi.stubGlobal('navigator', { userAgent: CHROME_UA });
  expect(isAndroid()).toBe(false);

  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone)' });
  expect(isAndroid()).toBe(false);
});

it('detects microphone and tab-audio capture', () => {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia() {}, getDisplayMedia() {} }, userAgent: CHROME_UA });
  expect(hasMicrophone()).toBe(true);
  expect(hasTabAudioCapture()).toBe(true);

  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia() {} }, userAgent: CHROME_UA });
  expect(hasTabAudioCapture()).toBe(false);

  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia() {}, getDisplayMedia() {} }, userAgent: 'Mozilla/5.0 (iPhone)' });
  expect(hasTabAudioCapture()).toBe(false); // desktop-only

  // Firefox (and Safari) expose getDisplayMedia but ignore audio capture, so
  // tab audio must not be offered there.
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia() {}, getDisplayMedia() {} }, userAgent: FIREFOX_UA });
  expect(hasTabAudioCapture()).toBe(false);

  vi.stubGlobal('navigator', { userAgent: 'x' });
  expect(hasMicrophone()).toBe(false);
  expect(hasTabAudioCapture()).toBe(false);
});

describe('resolveTuning', () => {
  it('layers a host\'s overrides over the declared defaults', () => {
    const tuning = resolveTuning({ a: 1, b: 2 }, { b: 3 }, 'Test');
    expect(tuning).toEqual({ a: 1, b: 3 });
    expect(Object.isFrozen(tuning)).toBe(true);
    expect(resolveTuning({ a: 1 })).toEqual({ a: 1 });
  });

  it('rejects a knob the scene does not declare', () => {
    expect(() => resolveTuning({ a: 1 }, { c: 1 }, 'Test')).toThrow('Test: unknown tuning "c" (tunable: a)');
    expect(() => resolveTuning({}, { c: 1 }, 'Test')).toThrow('(tunable: none)');
  });
});
