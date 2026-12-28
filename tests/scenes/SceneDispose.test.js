import { it, expect } from 'vitest';
import { blobSceneDefinition } from '../../scripts/scenes/BlobScene.js';
import { fairyDustSceneDefinition } from '../../scripts/scenes/FairyDustScene.js';
import { tunnelSceneDefinition } from '../../scripts/scenes/TunnelScene.js';
import { lightFallSceneDefinition } from '../../scripts/scenes/LightFallScene.js';
import { particleDanceSceneDefinition } from '../../scripts/scenes/ParticleDanceScene.js';
import { witnessVaultDefinition } from '../../scripts/scenes/WitnessVaultScene.js';
import { sunsetDriveDefinition } from '../../scripts/scenes/SunsetDriveScene.js';
import { christmasDefinition } from '../../scripts/scenes/ChristmasScene.js';
import { polyworldDefinition } from '../../scripts/scenes/PolyworldScene.js';
import { rectGrooveDefinition } from '../../scripts/scenes/RectGrooveScene.js';
import { worldsEndDefinition } from '../../scripts/scenes/WorldsEndScene.js';

// The stock AfterimagePass sizes itself from the window when it is built.
globalThis.window ??= { innerWidth: 1280, innerHeight: 720 };

// Enough of a WebGLRenderer for the scenes and EffectComposer to build without a GPU.
function fakeRenderer() {
  return {
    render() {},
    getPixelRatio: () => 1,
    getSize: (target) => target.set(1280, 720),
  };
}

const context = { renderer: fakeRenderer(), width: 1280, height: 720, pixelRatio: 1, platformMobile: false };

// Every render target held anywhere under a pass (bloom keeps arrays of them).
function renderTargets(root) {
  const found = new Set();
  const seen = new Set();
  const walk = (value, depth) => {
    if (!value || typeof value !== 'object' || seen.has(value) || depth > 3) return;
    seen.add(value);
    if (value.isWebGLRenderTarget) {
      found.add(value);
      return;
    }
    for (const child of Array.isArray(value) ? value : Object.values(value)) walk(child, depth + 1);
  };
  walk(root, 0);
  return [...found];
}

function watchDispose(target) {
  const watched = { disposed: false };
  target.addEventListener('dispose', () => { watched.disposed = true; });
  return watched;
}

const definitions = [
  blobSceneDefinition,
  fairyDustSceneDefinition,
  tunnelSceneDefinition,
  lightFallSceneDefinition,
  particleDanceSceneDefinition,
  witnessVaultDefinition,
  sunsetDriveDefinition,
  christmasDefinition,
  polyworldDefinition,
  rectGrooveDefinition,
  worldsEndDefinition,
];

it.each(definitions.map((d) => [d.name, d]))('%s gives back its GPU resources when disposed', (name, definition) => {
  const scene = definition.create(context);
  scene.activate();
  scene.setVariant(0);

  const watched = [];
  if (scene.postProcess) {
    const { composer } = scene.postProcess;
    const targets = renderTargets(composer.passes);
    targets.push(composer.renderTarget1, composer.renderTarget2);
    for (const target of targets) watched.push([`render target ${target.width}x${target.height}`, watchDispose(target)]);
  }
  // A scene without a composer may still hold a target of its own (Blob).
  for (const value of Object.values(scene)) {
    if (value?.isWebGLRenderTarget) watched.push(['the scene\'s own render target', watchDispose(value)]);
  }
  scene.scene.traverse((object) => {
    if (object.isInstancedMesh) watched.push([`instanced mesh ${object.type}`, watchDispose(object)]);
    if (object.geometry) watched.push([`geometry of ${object.type}`, watchDispose(object.geometry)]);
  });
  expect(watched.length).toBeGreaterThan(0);

  scene.dispose();

  const kept = watched.filter(([, state]) => !state.disposed).map(([label]) => label);
  expect(kept).toEqual([]);
});

it('the Light Fall chain holds bloom targets that must be released', () => {
  // Guards the check above: if the walk stopped finding the bloom mip chain, it would pass vacuously.
  const scene = lightFallSceneDefinition.create(context);
  scene.activate();
  expect(renderTargets(scene.postProcess.composer.passes).length).toBeGreaterThanOrEqual(10);
  scene.dispose();
});
