import { expect, it } from 'vitest';
import { particleDanceSceneDefinition } from '../../scripts/scenes/ParticleDanceScene.js';

it.each([[0, .65], [1, 3.30]])('uses the intended orbital speed at bass level %s', (bass, scale) => {
    const scene = particleDanceSceneDefinition.create({});
    scene.uniforms.motion.value.setScalar(bass);
    scene.onUpdate({ getAverage: () => bass }, { onBeat: false }, 1 / 60);
    expect(scene.uniforms.phase.value).toBeCloseTo(scene.speed * scale / 60, 8);
});

it('keeps orbital motion continuous across a beat while the corona launches a new wave', () => {
    const scene = particleDanceSceneDefinition.create({});
    const levels = [.2, .4, .5, .5, 1, .6];
    const audio = { getAverage: i => levels[i] };
    const dt = 1 / 60;
    scene.onUpdate(audio, { onBeat: false, strength: 0 }, dt);
    const u = scene.uniforms;
    const control = particleDanceSceneDefinition.create({});
    control.onUpdate(audio, { onBeat: false }, dt);
    control.onUpdate(audio, { onBeat: false }, dt);
    scene.onUpdate(audio, { onBeat: true, strength: .8 }, dt);
    expect(u.phase.value).toBe(control.uniforms.phase.value);
    expect(u.bands.value.x).toBeCloseTo(.3);
    expect(u.bands.value.y).toBe(.5);
    expect(u.bands.value.z).toBe(.8);
    expect(u.beatAge.value).toBe(0);
    expect(u.beatPower.value).toBe(.8);
    scene.onUpdate(audio, { onBeat: false, strength: .6 }, dt);
    expect(u.beatAge.value).toBe(dt);
});

it('eases into a loud passage and orbits the center at a stable distance', () => {
    const scene = particleDanceSceneDefinition.create({});
    const audio = { getAverage: () => 1 };
    const initial = scene.camera.position.clone();
    scene.onUpdate(audio, { onBeat: false }, 1 / 60);
    expect(scene.uniforms.motion.value.x).toBeLessThan(.1);
    for (let frame = 1; frame < 60; frame++) scene.onUpdate(audio, { onBeat: false }, 1 / 60);
    expect(scene.uniforms.motion.value.x).toBeGreaterThan(.9);
    expect(scene.camera.position.distanceTo(initial)).toBeGreaterThan(.3);
    expect(scene.camera.position.length()).toBeCloseTo(initial.length());
    expect(scene.camera.getWorldDirection(initial).dot(scene.camera.position.clone().normalize())).toBeCloseTo(-1);
});
