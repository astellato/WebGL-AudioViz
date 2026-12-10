import { it, expect } from 'vitest';
import { loadPresetReleasingPrograms } from '../../scripts/scenes/ButterchurnPrograms.js';

// A stand-in for Butterchurn 2.6.7 that swaps its shader pairs the way the
// engine's Renderer.loadPreset does, and counts live GL objects.
function fakeEngine() {
  const live = new Set();
  const gl = {
    createProgram() {
      const program = { shaders: [{}, {}] };
      live.add(program);
      for (const s of program.shaders) live.add(s);
      return program;
    },
    getAttachedShaders: (program) => program.shaders,
    deleteShader: (shader) => live.delete(shader),
    deleteProgram: (program) => live.delete(program),
  };
  const shader = () => ({ shaderProgram: gl.createProgram(), updateShader() { this.shaderProgram = gl.createProgram(); } });
  const renderer = { gl, warpShader: shader(), compShader: shader(), prevWarpShader: shader(), prevCompShader: shader() };
  const visualizer = {
    renderer,
    loadPreset(preset) {
      if (preset.broken) throw new Error('cannot compile');
      const r = renderer;
      [r.prevWarpShader, r.warpShader] = [r.warpShader, r.prevWarpShader];
      [r.prevCompShader, r.compShader] = [r.compShader, r.prevCompShader];
      r.warpShader.updateShader();
      r.compShader.updateShader();
    },
  };
  return { visualizer, renderer, live };
}

it('changing presets keeps a fixed number of shader programs', () => {
  const { visualizer, renderer, live } = fakeEngine();
  const start = live.size;
  for (let i = 0; i < 200; i++) loadPresetReleasingPrograms(visualizer, {}, 2);
  expect(live.size).toBe(start);
  // The programs the engine still draws or blends with are untouched.
  for (const key of ['warpShader', 'compShader', 'prevWarpShader', 'prevCompShader']) {
    expect(live.has(renderer[key].shaderProgram)).toBe(true);
  }
});

it('a preset that fails to load deletes nothing the engine still holds', () => {
  const { visualizer, live } = fakeEngine();
  loadPresetReleasingPrograms(visualizer, {}, 0);
  const before = live.size;
  expect(() => loadPresetReleasingPrograms(visualizer, { broken: true }, 0)).toThrow();
  expect(live.size).toBe(before);
});
