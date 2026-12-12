import { it, expect } from 'vitest';
import { MouseRun } from '../../scripts/scenes/HearthMouse.js';
import { CHRISTMAS } from '../../scripts/config.js';

const accent = { onBeat: true, strength: 1 };

it('turns progressively on a return run and lands between bounds', () => {
    const mouse = new MouseRun();
    mouse.update(null,0,CHRISTMAS.mouse.firstRest);
    mouse.update(accent,1,.01);
    mouse.update(null,0,2);
    mouse.update(null,0,CHRISTMAS.mouse.restSeconds);
    const heading = mouse.yaw;
    mouse.update(accent,1,.016);
    expect(Math.abs(mouse.yaw-heading)).toBeLessThan(.2);
    let bounds = 0;
    let airborne = false;
    for (let i=0; i<100; i++) {
        mouse.update(null,0,.01);
        if (mouse.lift > .6) airborne = true;
        if (airborne && mouse.lift < .1) {
            bounds++;
            airborne = false;
        }
    }
    expect(Math.cos(mouse.yaw)).toBeLessThan(0);
    expect(bounds).toBeGreaterThan(1);
    expect(mouse.lift).toBe(0);
});

it('waits for a loud accent with the rug in view', () => {
    const mouse = new MouseRun();
    const start = [mouse.x, mouse.z];
    mouse.update(accent,1,.05);
    mouse.update(null,1,CHRISTMAS.mouse.firstRest);
    mouse.update(accent,.15,.05);
    mouse.update({ onBeat: false, strength: 1 },1,.05);
    mouse.update({ onBeat: true, strength: .2 },1,.05);
    mouse.update(accent,1,.05,false);
    expect([mouse.x,mouse.z]).toEqual(start);
});

it('completes one run even if the music stops, then rests through repeated hits', () => {
    const mouse = new MouseRun();
    mouse.update(null,0,CHRISTMAS.mouse.firstRest);
    const start = mouse.x;
    mouse.update(accent,1,.05);
    expect(mouse.x).toBeGreaterThan(start);
    const leaving = mouse.x;
    for (let i=0; i<40; i++) mouse.update(null,0,.05);
    expect(mouse.x).toBeGreaterThan(leaving+1);
    expect(mouse.stride).toBe(0);
    const end = [mouse.x,mouse.z];
    for (let i=0; i<500; i++) mouse.update(accent,1,.05);
    expect([mouse.x,mouse.z]).toEqual(end);
    mouse.update(null,0,CHRISTMAS.mouse.restSeconds);
    mouse.update(accent,1,.05);
    expect([mouse.x,mouse.z]).not.toEqual(end);
});
