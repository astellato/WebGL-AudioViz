import { it, expect } from 'vitest';
import { MouseRun, hides } from '../../scripts/scenes/HearthMouse.js';
import { CHRISTMAS } from '../../scripts/config.js';

const settings = CHRISTMAS.mouse;
const accent = { onBeat: true, strength: 1 };
// Replays a fixed sequence instead of Math.random.
const dice = (...values) => {
    let i = 0;
    return () => values[i++%values.length];
};
const last = route => route[route.length-1];

// Runs until the current run (all its legs) is over; returns the bounds taken.
function finish(mouse) {
    let bounds = 0, airborne = false;
    for (let i = 0; i < 4000 && (mouse.progress < 1 || mouse.legs.length); i++) {
        mouse.update(null,0,.01);
        if (mouse.lift > .6) airborne = true;
        if (airborne && mouse.lift < .1) {
            bounds++;
            airborne = false;
        }
    }
    return bounds;
}

it('starts hidden and waits for a loud accent with its first spot in view', () => {
    const mouse = new MouseRun(dice(0));
    expect(mouse.hidden).toBe(true);
    const start = [mouse.x,mouse.z];
    expect(start).toEqual(last(hides[0]));
    mouse.update(accent,1,.05);
    mouse.update(null,1,settings.firstRest);
    mouse.update(accent,.15,.05);
    mouse.update({ onBeat: false, strength: 1 },1,.05);
    mouse.update({ onBeat: true, strength: .2 },1,.05);
    mouse.update(accent,1,.05,false);
    expect(mouse.hidden).toBe(true);
    expect([mouse.x,mouse.z]).toEqual(start);
    mouse.update(accent,1,.05);
    expect(mouse.hidden).toBe(false);
});

it('comes out from behind the tree round its far side, visits spots, then runs off to hide a while', () => {
    // Hidden behind the tree; two visits; hides off stage left next time, for the shortest time.
    const mouse = new MouseRun(dice(.99,0,.5,0,0,0));
    expect([mouse.x,mouse.z]).toEqual(last(hides[2]));
    mouse.update(null,0,settings.firstRest);
    mouse.update(accent,1,.05);
    // Out from behind the tree to its right, not through the presents.
    let leftmost = Infinity;
    for (let i = 0; i < 4000 && mouse.legs.length; i++) {
        mouse.update(null,0,.01);
        if (mouse.z < 2) leftmost = Math.min(leftmost, mouse.x);
    }
    expect(leftmost).toBeGreaterThan(4.3);
    expect(finish(mouse)).toBeGreaterThan(2);
    expect(mouse.z).toBeGreaterThan(1.5);
    expect(mouse.lift).toBe(0);
    // It rests through repeated hits, then goes on to its second spot.
    const first = [mouse.x,mouse.z];
    for (let i = 0; i < 100; i++) mouse.update(accent,1,.05);
    expect([mouse.x,mouse.z]).toEqual(first);
    mouse.update(null,0,settings.restSeconds);
    mouse.update(accent,1,.05);
    finish(mouse);
    expect([mouse.x,mouse.z]).not.toEqual(first);
    expect(mouse.hidden).toBe(false);
    // Then away off stage.
    mouse.update(null,0,settings.restSeconds);
    mouse.update(accent,1,.05);
    finish(mouse);
    expect(mouse.hidden).toBe(true);
    expect(mouse.x).toBeCloseTo(last(hides[0])[0]);
    // It stays hidden a good while before it will come out again.
    mouse.update(null,0,settings.hideSeconds[0]-1);
    mouse.update(accent,1,.05);
    expect(mouse.hidden).toBe(true);
    mouse.update(null,0,1);
    mouse.update(accent,1,.05);
    expect(mouse.hidden).toBe(false);
});

it('turns smoothly at the start of a run instead of snapping round', () => {
    const mouse = new MouseRun(dice(0));
    mouse.update(null,0,settings.firstRest);
    mouse.update(accent,1,.05);
    finish(mouse);
    mouse.update(null,0,settings.restSeconds);
    const heading = mouse.yaw;
    mouse.update(accent,1,.016);
    expect(Math.abs(mouse.yaw-heading)).toBeLessThan(.3);
});
