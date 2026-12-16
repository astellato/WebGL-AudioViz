import { it, expect } from 'vitest';
import { witnessVaultDefinition } from '../../scripts/scenes/WitnessVaultScene.js';
import { faceDepth } from '../../scripts/scenes/WitnessFace.js';
import { WITNESS_VAULT } from '../../scripts/config.js';
import { UnrealBloomOutputPass } from '../../scripts/OutputFusion.js';

function makeScene(context = {}) {
  const renderer = { render() {}, getPixelRatio: () => 1, getSize: (target) => target.set(1280, 720) };
  const scene = witnessVaultDefinition.create({ renderer, width: 1280, height: 720, pixelRatio: 1, ...context });
  scene.render = () => {};
  scene.activate();
  return scene;
}
const steady = (level) => ({ getAverage: () => level });
function run(scene, seconds, audio, dt = 1/60) {
  for (let i = 0; i < seconds/dt; i++) scene.update(audio, {}, dt);
}

it('carves a nose that stands out, eyes that sit back and a chin above the neck', () => {
  const eye = 0.44;
  expect(faceDepth(0, -0.2)).toBeGreaterThan(faceDepth(0.2, -0.2)+0.2);
  expect(faceDepth(eye, 0.2)).toBeLessThan(faceDepth(eye, 0.45));
  expect(faceDepth(0, -0.9)).toBeGreaterThan(faceDepth(0, -1.3)+0.4);
});

it('keeps drifting in silence and responds independently to bands and onsets', () => {
  const scene = makeScene();
  const u = scene.uniforms;
  const levels = [0, 0, 0, 0, 0, 0];
  const audio = { getAverage: (band) => levels[band] };
  const before = scene.camera.position.clone();
  scene.update(audio, {}, 0.05);
  expect(scene.camera.position.distanceTo(before)).toBeGreaterThan(0);
  expect(u.flow.value).toBeGreaterThan(0);
  const idle = scene.speed;
  levels[0] = levels[3] = 1;
  scene.update(audio, {}, 0.05);
  expect(scene.speed).toBeGreaterThan(idle);
  expect(u.middle.value).toBeGreaterThan(0);
  expect(u.high.value).toBe(0);
  scene.update(audio, { onBeat: true, strength: 0.8 }, 0.05);
  expect(u.wave.value).toBe(0);
  expect(u.pulse.value).toBe(0.8);
  scene.dispose();
});

it('holds its course through steady music and turns when the music changes', () => {
  const scene = makeScene();
  // The heading a change turns to is random, and a climb comes back to a level
  // heading through a shaft: pin the draw so the assertion is about the turn
  // happening, not about which way it went.
  scene.flight.random = () => 0.9;   // never a climb, so the turn stays level
  run(scene, 20, steady(0.2));
  expect(scene.flight.to).toBe('north');
  run(scene, 8, steady(0.9));
  expect(['east', 'west']).toContain(scene.flight.to);
  scene.dispose();
});

it('opens the oculus before it flies through and closes it behind', () => {
  const scene = makeScene();
  run(scene, 1, steady(0));
  expect(scene.uniforms.oculus.value).toBeLessThan(0);
  scene.flight.pending = 'up';
  let open = -1;
  for (let i = 0; i < 1200 && scene.flight.from !== 'up'; i++) {
    scene.update(steady(0), {}, 1/60);
    open = scene.uniforms.oculus.value;
  }
  expect(open).toBeGreaterThan(1.2);
  run(scene, 20, steady(0));
  expect(scene.uniforms.oculus.value).toBeLessThan(0);
  scene.dispose();
});

it('draws no more pixels than the budget, and fewer when frames are slow', () => {
  const scene = makeScene({ width: 3840, height: 2160 });
  const pixels = () => scene.postProcess.width*scene.postProcess.height*scene.postProcess.pixelRatio**2;
  const sharp = pixels();
  expect(sharp).toBeLessThanOrEqual(WITNESS_VAULT.quality.desktop.pixels*1.001);
  run(scene, 3, steady(0), 0.05);
  expect(pixels()).toBeLessThan(sharp);
  run(scene, 60, steady(0), 0.05);
  expect(scene.scale).toBe(WITNESS_VAULT.quality.minScale);
  scene.dispose();
});

it('converts for output in the bloom pass, not an OutputPass, and ends with FXAA', () => {
  const scene = makeScene();
  const passes = scene.postProcess.composer.passes;
  expect(passes.at(-1)).toBe(scene.postProcess.fxaaPass);
  expect(passes.some((pass) => pass.isOutputPass)).toBe(false);
  expect(passes.filter((pass) => pass instanceof UnrealBloomOutputPass)).toHaveLength(1);
  scene.dispose();
});

it('frees the face map', () => {
  const scene = makeScene();
  let freed = false;
  scene.uniforms.faceMap.value.addEventListener('dispose', () => { freed = true; });
  scene.dispose();
  expect(freed).toBe(true);
});
