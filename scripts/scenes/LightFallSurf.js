/*
    LightFallSurf.js - the camera's surf line through the Light Fall canyon.

    The camera rides the canyon like a surfer on a wave face: it carves from
    side to side along the canyon's curve, climbing the walls toward each edge,
    floats through each turn and swings back down through the centre. Its eyes
    lead into the direction of travel and drift back to the convergence a beat
    later. It rides higher as the music gets louder and bobs on the beat.

    Everything here is continuous to the second derivative: no velocity or
    acceleration ever jumps in a frame, which is what reads as water rather
    than machinery. Kept free of three.js so it can be unit-tested headless.

    Copyright © 2021 Anthony Stellato
*/

const SURF_DEFAULTS = {
    // carve along the canyon's curve
    radius: 4.5,         // curve radius; the trails' ring is concentric with it
    swing: 7.2,          // arc reach of the line; the follow spring trims it to ~75° up the curve
    swingJitter: 0.15,   // each carve reaches a slightly different edge (fraction)
    period: 9.0,         // seconds for a full left-right-left carve at rest
    periodEnergy: 0.35,  // carves this much faster (fraction) at full energy
    follow: 2.2,         // spring (rad/s) the board follows the line with: inertia
    ampEase: 2.0,        // seconds a new edge eases in over

    // banking into the turn
    bank: 0.03,          // roll (radians) per unit/s² of lateral acceleration
    maxBank: 0.09,       // roll limit, radians

    // eyes: lead into the direction of travel, return to the convergence
    lookLead: 1.6,       // look-target offset per unit/s of camera velocity
    lookFollow: 1.6,     // spring (rad/s) the eyes follow with: the delay back to centre

    // height on the wave face: the level is pre-smoothed, then a spring rides it
    rideHeight: 1.4,     // extra height at full energy, world units
    levelSmooth: 0.3,    // seconds; takes the frame-to-frame jitter off the level
    riseFollow: 1.8,     // spring (rad/s) rising toward a louder level
    sinkFollow: 0.8,     // spring (rad/s) sinking back when it gets quieter

    // beat bob: each beat feeds a swell the board floats up on over ~0.6 s and
    // rolls off over ~2 s, dipping a little past rest like water. Runs of strong
    // beats stack into a higher ride; uneven ones roll it up and down.
    bobKick: 0.5,        // swell fed per full-strength beat, world units
    bobDecay: 0.35,      // seconds the swell takes to fall away
    bobSwell: 0.15,      // seconds the swell takes to build under the board
    bobFollow: 4.5,      // spring (rad/s) the board floats on the swell with
    bobDamping: 0.3,     // the float's damping ratio: below 1 it rolls past and back
    maxBob: 0.8,         // clamp on the swell, world units

    maxStep: 0.05,       // longest deltaTime integrated in one sub-step, seconds
    maxDelta: 0.25,      // longer frames (tab hitch) are capped to this
};

/**
 * Bend the carve onto the canyon's cross-section: `arc` is the distance along
 * a circle of `radius` whose lowest point sits at the origin, so the centre of
 * the carve is the bottom of the bowl and each edge climbs the wall like the
 * trails do.
 *
 * @param {number} arc distance along the curve
 * @param {number} radius curve radius
 * @param {{x:number,y:number}} out
 * @returns {{x:number,y:number}} `out`
 */
function arcPosition(arc, radius, out) {
    const theta = arc / radius;
    out.x = radius * Math.sin(theta);
    out.y = radius * (1 - Math.cos(theta));
    return out;
}

/**
 * @param {Partial<typeof SURF_DEFAULTS>} [options]
 * @param {() => number} [random] source of [0,1) used to vary each carve's edge
 */
function createSurf(options = {}, random = Math.random) {
    const o = { ...SURF_DEFAULTS, ...options };
    const surf = {
        o,
        random,
        phase: random() * Math.PI * 2,
        amp: o.swing,
        ampTarget: o.swing,
        arc: 0,
        arcV: 0,
        arcA: 0,
        level: 0,
        energy: 0,
        energyV: 0,
        swellDrive: 0,
        swell: 0,
        bob: 0,
        bobV: 0,
        lookX: 0, lookY: 0, lookVX: 0, lookVY: 0,
        // outputs
        x: 0, y: 0, roll: 0,
        _p: { x: 0, y: 0 },
    };
    // start on the line, already moving, so the first frames don't lurch
    surf.arc = surf.amp * Math.sin(surf.phase);
    surf.arcV = surf.amp * Math.cos(surf.phase) * (2 * Math.PI / o.period);
    place(surf);
    return surf;
}

// critically damped spring step toward `target` (semi-implicit Euler)
function springAccel(x, v, target, omega) {
    return omega * omega * (target - x) - 2 * omega * v;
}

function place(surf) {
    const o = surf.o;
    const p = arcPosition(surf.arc, o.radius, surf._p);
    surf.x = p.x;
    surf.y = p.y + surf.energy * o.rideHeight + surf.bob;
}

function substep(surf, level, dt) {
    const o = surf.o;

    // energy: de-jittered level, then a spring that rises quicker than it
    // sinks, so the ride feels buoyant and its speed never jumps
    surf.level += (level - surf.level) * (1 - Math.exp(-dt / o.levelSmooth));
    const omega = surf.level > surf.energy ? o.riseFollow : o.sinkFollow;
    surf.energyV += springAccel(surf.energy, surf.energyV, surf.level, omega) * dt;
    surf.energy += surf.energyV * dt;

    // the line: a slow sine whose speed breathes with the energy, and whose
    // reach is re-picked as it crosses the centre so every carve differs a bit
    const prevSin = Math.sin(surf.phase);
    surf.phase += dt * (2 * Math.PI / o.period) * (1 + o.periodEnergy * surf.energy);
    const sin = Math.sin(surf.phase);
    if (prevSin !== 0 && Math.sign(sin) !== Math.sign(prevSin)) {
        surf.ampTarget = o.swing * (1 - o.swingJitter * surf.random());
    }
    surf.amp += (surf.ampTarget - surf.amp) * (1 - Math.exp(-dt / o.ampEase));
    const line = surf.amp * sin;

    // the board follows the line on a spring: inertia, and no corners anywhere
    const a = springAccel(surf.arc, surf.arcV, line, o.follow);
    surf.arcV += a * dt;
    surf.arc += surf.arcV * dt;
    surf.arcA += (a - surf.arcA) * (1 - Math.exp(-dt / 0.2));

    // beat swell: each kick builds under the board, then falls away; the board
    // rides it on a spring
    surf.swellDrive *= Math.exp(-dt / o.bobDecay);
    surf.swell += (surf.swellDrive - surf.swell) * (1 - Math.exp(-dt / o.bobSwell));
    const ba = o.bobFollow * o.bobFollow * (surf.swell - surf.bob)
        - 2 * o.bobDamping * o.bobFollow * surf.bobV;
    surf.bobV += ba * dt;
    surf.bob += surf.bobV * dt;

    // eyes: lead along the direction of travel on the curve, then drift back
    const theta = surf.arc / o.radius;
    const leadX = Math.cos(theta) * surf.arcV * o.lookLead;
    const leadY = Math.sin(theta) * surf.arcV * o.lookLead;
    const lx = springAccel(surf.lookX, surf.lookVX, leadX, o.lookFollow);
    const ly = springAccel(surf.lookY, surf.lookVY, leadY, o.lookFollow);
    surf.lookVX += lx * dt; surf.lookX += surf.lookVX * dt;
    surf.lookVY += ly * dt; surf.lookY += surf.lookVY * dt;
}

/**
 * Advance the surf by `deltaTime`.
 *
 * @param {ReturnType<typeof createSurf>} surf
 * @param {{ energy: number, onBeat: boolean, strength: number }} input
 *   energy: overall level 0..1; onBeat/strength: this frame's beat packet
 * @param {number} deltaTime seconds
 * @returns {typeof surf} `surf`, with x, y (camera), lookX, lookY (offset of
 *   the eye target from the convergence) and roll updated
 */
function stepSurf(surf, input, deltaTime) {
    const o = surf.o;
    const total = Math.min(Math.max(deltaTime || 0, 0), o.maxDelta);
    const level = Math.min(Math.max(input.energy || 0, 0), 1);

    if (input.onBeat) {
        const strength = Math.min(Math.max(input.strength || 0, 0), 1);
        surf.swellDrive = Math.min(surf.swellDrive + o.bobKick * strength, o.maxBob);
    }

    const steps = Math.max(1, Math.ceil(total / o.maxStep));
    for (let i = 0; i < steps; i++) substep(surf, level, total / steps);

    // bank into the turn (lean toward the acceleration along the curve)
    surf.roll = Math.min(Math.max(-surf.arcA * o.bank, -o.maxBank), o.maxBank);
    place(surf);
    return surf;
}

export { createSurf, stepSurf, arcPosition, SURF_DEFAULTS };
