import { describe, it, expect, vi } from 'vitest';

vi.mock('../../scripts/PostProcessHandler.js', () => ({
  PostProcessHandler: class {
    chain = [];
    setSize() {} render() {}
    addRenderPass() { this.chain.push('render'); } addUnrealBloomPass() { this.chain.push('bloom'); }
    addUnrealBloomOutputPass() { this.chain.push('bloom+output'); }
    addOutputPass() { this.chain.push('output'); } addAfterImagePass() { this.chain.push('afterimage'); }
  },
}));

import * as THREE from 'three';
import { LightFallScene, lightFallSceneDefinition } from '../../scripts/scenes/LightFallScene.js';
import { canyonPoint, canyonTangent } from '../../scripts/scenes/LightFallField.js';

const fakeAudio = () => ({
  getRelativeTotal: () => 0,
  getSpectrum: () => new Float32Array(256),
  getAverage: () => 0,
});
const fakeBeats = () => ({ onBeat: false, strength: 0, location: 0, band: 0 });
const makeScene = (platformMobile = false) => new LightFallScene({
  id: 'lightfall',
  name: 'Light Fall',
  variants: lightFallSceneDefinition.variants,
  renderer: { render: vi.fn() },
  context: { width: 800, height: 600, pixelRatio: 1, platformMobile },
});

it('keeps the scene id, name and five variants', () => {
  expect(lightFallSceneDefinition.id).toBe('lightfall');
  expect(lightFallSceneDefinition.variants).toHaveLength(5);
});

it('converts for output in the bloom pass, the last of its chain, not an OutputPass', () => {
  expect(makeScene().postProcess.chain).toEqual(['render', 'bloom+output']);
});

it('applies a variant before build without throwing', () => {
  const scene = makeScene();
  expect(() => scene.setVariant(2)).not.toThrow();
});

it('builds and updates on silent audio without NaN', () => {
  const scene = makeScene();
  scene.activate();
  expect(lightFallSceneDefinition.create({ renderer: { render: vi.fn() }, platformMobile: false })).toBeTruthy();
  scene.update(fakeAudio(), fakeBeats(), 0.016);
  for (const m of scene.photonMesh.instanceMatrix.array) {
    expect(Number.isFinite(m)).toBe(true);
  }
});

it('lays each photon on its trail, stretched along it and turned to the camera', () => {
  const scene = makeScene();
  scene.activate();
  scene.update(fakeAudio(), fakeBeats(), 1 / 60);
  const { track, s, count } = scene.photonState;
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  const p = { x: 0, y: 0, z: 0 }, t = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < count; i += 37) {
    matrix.fromArray(scene.photonMesh.instanceMatrix.array, i * 16);
    matrix.decompose(at, turn, size);
    canyonPoint(scene.field, track[i], s[i], p);
    canyonTangent(scene.field, track[i], s[i], t);
    expect(at.distanceTo(new THREE.Vector3(p.x, p.y, p.z))).toBeLessThan(1e-5);
    // A rotation and a scale only, the narrow side across the trail.
    expect(matrix.determinant()).toBeGreaterThan(0);
    expect(size.x).toBeCloseTo(0.06, 5);
    expect(size.y).toBeGreaterThan(size.x);
    const along = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
    expect(along.dot(new THREE.Vector3(t.x, t.y, t.z))).toBeCloseTo(1, 5);
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(turn);
    const toCamera = scene.camera.position.clone().sub(at);
    expect(facing.dot(along)).toBeCloseTo(0, 5);
    expect(facing.dot(toCamera)).toBeCloseTo(toCamera.length() * Math.sqrt(1 - (toCamera.dot(along) / toCamera.length()) ** 2), 4);
  }
});

it('surfs the camera sideways, its eyes on the convergence plus the surf lead', () => {
  const scene = makeScene();
  scene.activate();
  let maxX = 0;
  for (let i = 0; i < 300; i++) {
    scene.update(fakeAudio(), fakeBeats(), 1 / 60);
    maxX = Math.max(maxX, Math.abs(scene.camera.position.x));
    // the view axis points at the convergence, offset by the eyes' lead
    const target = { x: scene.surf.lookX, y: 4.8 + scene.surf.lookY, z: -30 };
    const dir = scene.camera.getWorldDirection(scene.camera.position.clone());
    const to = { x: target.x - scene.camera.position.x, y: target.y - scene.camera.position.y, z: target.z - scene.camera.position.z };
    const len = Math.hypot(to.x, to.y, to.z);
    expect(dir.x * to.x / len + dir.y * to.y / len + dir.z * to.z / len).toBeGreaterThan(0.9999);
  }
  expect(maxX).toBeGreaterThan(0.5);
});

it('climbs the canyon wall as it carves out from the centre', () => {
  const scene = makeScene();
  scene.activate();
  let atCentre = Infinity, atEdge = -Infinity, maxX = 0;
  for (let i = 0; i < 900; i++) {
    scene.update(fakeAudio(), fakeBeats(), 1 / 60);
    const { x, y, z } = scene.camera.position;
    expect(z).toBe(-3);
    if (Math.abs(x) < 0.2) atCentre = Math.min(atCentre, y);
    if (Math.abs(x) > maxX) { maxX = Math.abs(x); atEdge = y; }
  }
  expect(atEdge).toBeGreaterThan(atCentre + 1);
});

it('never shows the near end of a trail, nor runs into one, anywhere along the carve', () => {
  const beat = { onBeat: true, strength: 1, location: 0.5, band: 0 };
  const loud = { ...fakeAudio(), getRelativeTotal: () => 1 };
  const runs = [
    // loud with beats: highest ride; quiet: furthest up the curve
    [1600, 900, loud, (i) => (i % 30 === 0 ? beat : fakeBeats())],
    [390, 844, loud, (i) => (i % 30 === 0 ? beat : fakeBeats())],
    [1600, 900, fakeAudio(), () => fakeBeats()],
    [390, 844, fakeAudio(), () => fakeBeats()],
  ];
  const p = { x: 0, y: 0, z: 0 };
  for (const [w, h, audio, beats] of runs) {
    const scene = new LightFallScene({
      id: 'lightfall', name: 'Light Fall', variants: lightFallSceneDefinition.variants,
      renderer: { render: vi.fn() }, context: { width: w, height: h, pixelRatio: 1, platformMobile: false },
    });
    scene.activate();
    let clearance = Infinity;
    for (let i = 0; i < 1500; i++) {
      scene.update(audio, beats(i), 1 / 60);
      if (i % 10) continue;
      scene.camera.updateMatrixWorld();
      const cam = scene.camera.position;
      for (let t = 0; t < scene.field.trailCount; t++) {
        canyonPoint(scene.field, t, 0, p);
        const c = new THREE.Vector3(p.x, p.y, p.z).project(scene.camera);
        const onScreen = c.z > -1 && c.z < 1 && Math.abs(c.x) <= 1 && Math.abs(c.y) <= 1;
        expect(onScreen).toBe(false);
        for (let k = 0; k <= 20; k++) {
          canyonPoint(scene.field, t, k / 40, p);
          clearance = Math.min(clearance, Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z));
        }
      }
    }
    expect(clearance).toBeGreaterThan(0.8);
  }
});

it('uses a smaller tier on mobile', () => {
  const desktop = makeScene(false);
  const mobile = makeScene(true);
  desktop.activate(); mobile.activate();
  expect(mobile.photonMesh.count).toBeLessThan(desktop.photonMesh.count);
});
