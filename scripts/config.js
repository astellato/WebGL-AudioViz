/*
    config.js - tuning constants for the AudioSphere visualizer

    Everything here is read-only after import. Mutable per-frame state
    (uniform values, scene handles, timing) lives on AudioSphereApp.
*/

// FFT 2048 gives ~23 Hz bins at 48 kHz. The log spaced bands and the beat
// detector both work below ~100 Hz, which 512 (94 Hz bins) cannot resolve: at
// 512 the lowest bands collapse onto one bin and beat recall drops sharply.
export const FFT_SIZE = 2048;
export const AUDIO_LEVELS = 6;

// Polyworld: a repeating map in triangle-grid units. The flight is free to
// turn anywhere; the far corners of the view must fit inside half the map.
export const POLYWORLD = {
    size: 192, tile: 24, maxLevel: 4, bank: .42,
    start: { x: 94, z: 100, heading: .52 },
    altitude: 22, speedClimb: 2.5, fov: 49, pitch: 1.035,
    idleSpeed: .95, peakSpeed: 20.4, speedSeconds: .62,
    change: { bands: AUDIO_LEVELS, fastSeconds: .43, slowSeconds: 4, threshold: .115, cooldownSeconds: 2.6 },
    turnSeconds: 2.3, turnAngle: .92,
    // The front reaches the near edge on the beat. Its distant origin
    // stays behind the flight and within half a map of the camera.
    rippleSpeed: 38, rippleSeconds: 1.8, rippleRadius: 56, rippleFan: 1.32,
    rippleInterval: .85, rippleHeight: 1.9, rippleHalfWidth: 5.3,
    // Decks at three heights, the flock flying between the upper two. Each
    // samples the shared density field at its own offset, the upper ones
    // transposed so their shapes differ, and drifts with a whole multiple
    // of the wind so it wraps with the map. sparse raises the threshold.
    clouds: {
        spacing: .31, threshold: 1.62, step: .36, growth: .12,
        decks: [
            { base: 8.7, layers: 3, offset: [0, 0], wind: 1, sparse: 0 },
            { base: 12.4, layers: 2, offset: [61, 23], wind: 2, sparse: .05 },
            { base: 16.8, layers: 1, offset: [37, 109], wind: 3, sparse: .38 },
        ],
    },
    // Sketches: switch each on or off to compare them.
    extras: { flock: true, grove: true, lanterns: true },
    // Flies ahead of and below the camera, above the clouds. The wings beat
    // once per estimated beat; strong beats scatter the formation.
    flock: {
        count: 17, size: .6, ahead: 6, drop: 7.5, lead: .7, spread: [3.2, 2.2, .9],
        scatterStrength: .8, kick: 4.5, spring: 6, damping: 2.4,
    },
    // Trees on inland triangles. Louder mids grow more.
    grove: { trees: .08, inland: 1.2, growSeconds: 1.4, pulseSeconds: .25 },
    // Released from land on beats, as if by people below, carried up and
    // along by the wind. At night the nearest few light their surroundings.
    lanterns: {
        count: 80, size: 1.8, lifeSeconds: 7, rise: [.7, 1.6], interval: .4, perBeat: 2,
        reach: [3, 28], width: [5, .55], tries: 8,
        lights: 12, falloff: .45, tint: 6, glow: .06,
    },
    // Night: the world dims, and slanted shafts of moonlight drift across it
    // with the wind, each leaving a pool of light where it meets the ground.
    moonlight: {
        dim: .62, shafts: 5, lifeSeconds: [9, 15], fade: [2, 3], radius: [1.6, 3.2],
        reach: [4, 30], width: [4, .5], top: 19, lift: 4, beam: .11,
    },
    variants: [
        {
            name: 'Cascade', deep: '#18385e', sea: '#258cc6', shoal: '#5be3ea',
            grove: '#11624b', grass: '#37ba6b', sunlit: '#ace563', sand: '#ffb411',
            cloud: '#e5faff', shade: '#82c6ed', haze: '#9ad9ef', lantern: '#ffcf6b', night: 0,
        },
        {
            name: 'Afterglow', deep: '#211c53', sea: '#4954ac', shoal: '#ec89b2',
            grove: '#153357', grass: '#168987', sunlit: '#e9c47b', sand: '#ff7950',
            cloud: '#ffe2cd', shade: '#ad86c5', haze: '#efaac6', lantern: '#ffb25c', night: 0,
        },
        {
            // Moonlit and cool, so the lanterns are the warmest thing in view.
            name: 'Night', deep: '#03081a', sea: '#0a1736', shoal: '#1f4a70',
            grove: '#04121b', grass: '#0f2a2e', sunlit: '#33585a', sand: '#5a4330',
            cloud: '#8494bb', shade: '#1a2342', haze: '#0a1430', lantern: '#ffaa45', night: 1,
            moon: '#a9c8ff',
        },
    ],
};

// Rect Groove: a lattice of outlined cubes that the music stretches into bars.
// Distances are in cells of the lattice.
export const RECT_GROOVE = {
    size: 7,                    // boxes along each edge; odd, so all three axes weave alike
    fov: 36, pitch: .615,       // radians; .615 looks straight down the cube's diagonal
    radius: 6.45,               // of the sphere the camera keeps in view
    pen: .0013,                 // half an outline's width, as a share of the shorter side
    bloom: [.25, .4, .55],
    // The music runs outward from the middle, this much later per cell.
    history: { rate: 60, samples: 96, secondsPerCell: .13 },
    // What a box hears: some of its band's level, and more of how far that is
    // from where it has lately settled.
    drive: {
        level: .5, contrast: 2, settleSeconds: 2.5,
        attackSeconds: .045, releaseSeconds: .16, beatSeconds: .17,
    },
    // How far each axis is pulled from cubes to bars: by how loud the music
    // stands in its recent range, by the axis' own two bands, and by onsets.
    stretch: {
        standing: .65, own: 1.1, kick: .65, spill: .35, hold: .5,
        energySeconds: .4, rangeSeconds: 12, minRange: .25, presentAt: .2,
        kickSeconds: .22, attackSeconds: .06, releaseSeconds: .22,
    },
    // Sides of a cube: in silence, from quiet to loud, and an anchor's share of
    // that once the bars are out. Under 1, so neighbours never touch.
    cube: { rest: .34, min: .07, max: .94, anchor: .3 },
    // share: what a silent bar still claims of its line. reach: how far a loud
    // line runs out past the cube.
    bar: { share: .05, reach: 3.4, thin: .16, thick: .38, gap: .2, minGap: .05 },
    sway: .22, nod: .1, leanSeconds: .7, punch: .045,   // the camera's answers, in radians and as a share of distance
    change: { bands: AUDIO_LEVELS, fastSeconds: .6, slowSeconds: 5, threshold: .12, cooldownSeconds: 6 },
    turnSeconds: 1.7,
    // low, mid, high: bottom to top of the lattice. hot: a beat passing through.
    variants: [
        { name: 'Brass and Sky', low: '#1eaaff', mid: '#6fd08a', high: '#ffc400', hot: '#fff3c4', paper: '#050505' },
        { name: 'Coral', low: '#ff6f50', mid: '#ff7f60', high: '#ff9270', hot: '#ffe3d2', paper: '#050505' },
        { name: 'Ultraviolet', low: '#5b3dff', mid: '#b43dff', high: '#ff3fa8', hot: '#c9fbff', paper: '#06030d' },
        { name: 'Blueprint', low: '#5fa9ff', mid: '#8cc4ff', high: '#d8efff', hot: '#ffd98a', paper: '#071a3a' },
    ],
};

// World's End: distances are in radii of the sphere, which sits at the origin.
export const WORLDS_END = {
    rings: 86,
    // The rings spread by the same share each time, so the pattern looks alike
    // at every distance. start is inside the sphere, where new rings are born.
    surface: { start: .66, growth: .053, base: -.5, well: .35, bowl: .0066 },
    // Arms round the sphere. In the net they are all alike; loose, each has
    // chevrons `period` columns wide on every `stride`th ring, raised by
    // `lift` cells. Flat arms are straight rungs. Every period is even.
    arms: [
        { cells: 8, period: 8, stride: 4, lift: -.4, flat: true },
        { cells: 16, period: 2, stride: 1, lift: .4 },
        { cells: 16, period: 4, stride: 2, lift: 1.4 },
        { cells: 8, period: 8, stride: 4, lift: 0 },
        { cells: 20, period: 2, stride: 1, lift: .8 },
        { cells: 4, period: 4, stride: 2, lift: .3, flat: true },
        { cells: 16, period: 4, stride: 2, lift: .2 },
        { cells: 14, period: 2, stride: 1, lift: 1.6 },
        { cells: 6, period: 6, stride: 4, lift: -.3, flat: true },
        { cells: 16, period: 8, stride: 4, lift: .6 },
        { cells: 18, period: 2, stride: 1, lift: 0 },
        { cells: 12, period: 4, stride: 2, lift: -.4 },
        { cells: 14, period: 2, stride: 1, lift: 1 },
    ],
    zigzag: { near: .85, far: .6 },     // depth in rings, per half period
    // Rings a second. repeat: a whole number of every stride, and even.
    flow: { idle: .15, energy: .5, repeat: 4 },
    // Every ring turns at the pace of its own band, in radians a second: idle,
    // more by its level, and up to surge more or less by how far it stands from
    // what is usual; contrast: how small a change already counts.
    // tie and home: how fast a ring falls back in with its neighbours, and with
    // the whole net. rings: the first plays the lowest band, the last the
    // highest; spectrum: those bands, as shares of the analyzer's bins.
    turn: {
        idle: .012, level: .08, surge: .45, contrast: 7, tie: 8, home: .8,
        attackSeconds: .05, releaseSeconds: .3, usualSeconds: 2,
        rings: [6, 72], spectrum: { from: .002, to: .4 },
    },
    swell: .035,                        // how much the sphere grows with the bass
    history: { rate: 60, samples: 160, secondsPerRing: .03 },
    drive: { attackSeconds: .07, releaseSeconds: .35, beatSeconds: .22, energySeconds: 1.2, bassSeconds: .15 },
    // Radians and radians a second.
    camera: {
        fov: 48, minAcross: 38, yaw: .6, orbit: .03, orbitEnergy: .05,
        pitch: .56, pitchSwing: .3, distance: 9.6, distanceSwing: 2.8, roll: .5,
    },
    // Where the sphere sits in the picture, as shares of half its width and
    // height: it circles the middle at `reach`, out and in by `sway`, a little
    // high so that the folds fill the foreground. from, pace: radians, a second.
    frame: { reach: [.5, .42], sway: .16, high: .06, from: .7, pace: .055 },
    // Every so often it comes to the middle for a while, easing in and out.
    centre: { everySeconds: 80, seconds: 18 },
    // Now and then it slides out toward the side it is on: when the music
    // changes, at most once in restSeconds, and otherwise once in everySeconds.
    glance: { slide: .36, seconds: 8, restSeconds: 90, everySeconds: 150 },
    change: { bands: AUDIO_LEVELS, fastSeconds: .6, slowSeconds: 5, threshold: .12, cooldownSeconds: 6 },
    // loose: how much sooner the net comes undone. stroke: a loose line's half
    // width, as a share of a cell. pen: the least it may be, as a share of the
    // screen's shorter side. relief: how far the arms' lifts
    // part them in height. quiet: ink left in silence. twist: of the spiral, near
    // and far.
    variants: [
        { name: 'Folded', paper: '#1d1d1d', ink: '#e8e8e8', orb: '#000000', loose: -.7, stroke: 0, pen: .0008, relief: 1, quiet: .5, twist: [.12, .05] },
        { name: 'Void', paper: '#000000', ink: '#ffffff', orb: '#000000', loose: -.12, stroke: .035, pen: .0008, relief: 1, quiet: .5, twist: [.2, .12] },
        { name: 'Unravelled', paper: '#000000', ink: '#ffffff', orb: '#000000', loose: 1, stroke: .1, pen: .0011, relief: 2.2, quiet: .7, twist: [1.1, .12] },
        { name: 'Paper', paper: '#e9e9e6', ink: '#0a0a0a', orb: '#000000', loose: .06, stroke: .06, pen: .0012, relief: 1, quiet: .88, twist: [.2, .12] },
    ],
};

export const CHRISTMAS = {
    tourSeconds: 127,
    // One roll per visit to the window and globe, independent of frame rate.
    surprises: {
        sleighChance: .22, waveChance: .08, flightSeconds: 5, waveSeconds: 3.6,
        elfChance: .6, gazeChance: .12,
    },
    attackSeconds: [.065, .105, .055],
    releaseSeconds: [.21, .32, .19],
    sweepSeconds: 1.65,
    sweepInterval: 1.5,
    sparkInterval: 0.65,
    steamResponse: .24,
    // The mouse hides off stage or behind the tree. Now and then, on a loud
    // accent, it comes out, darts between a few spots on the rug, then runs
    // off to hide again and stays hidden a good while.
    mouse: {
        restSeconds: 14, firstRest: 6, strength: .72, loudness: .68,
        speed: 2.85, boundLength: .53, turnSeconds: .19, sniffSeconds: 5.3,
        visits: [1, 3], hideSeconds: [60, 150],
    },
    // The tree stands in the middle of the toy train's oval, which clears the
    // hearth on the left and the wainscot behind.
    // boughs: the lowest needles hang no lower, so presents fit beneath them.
    tree: { x: 3.85, z: 1.98, boughs: .62 },
    // A snow globe ornament hung at the front of the tree, half way up; the
    // flakes inside fall and swirl with the treble.
    globe: {
        x: 3.85, y: 2.3, z: 2.84, radius: .14, flakes: 70,
        fall: [.012, .2], swirl: [.15, 2.6],    // metres and radians per second, silent to full treble
    },
    // The tour's frame never shows the back wall beyond these x: past the
    // bookcase on the left, or just beyond the portrait frame on the right.
    tourBounds: [-7.15, 8.95],
    train: {
        radii: [1.76, 1.6],         // track oval, metres along x and z
        wheelRadius: .041,          // the drivers turn once per beat at cruising speed
        fallbackBpm: 112,           // until (or if) the host's analyzer reports a tempo
        idleSpeed: .07,             // metres per second in silence
        presenceSeconds: 1.6,       // how slowly the train notices music starting or stopping
        speedSeconds: .6,           // how quickly the speed eases toward its target
        surge: 1.1,                 // extra metres per second per unit of sudden bass
        bassFloorSeconds: .6,       // the slow bass level a surge is measured against
        puffsPerSecond: 3.4,        // steam at full vocal-range level
        idlePuffsPerSecond: .25,
        puffSeconds: 2.1,
    },
    snowCount: 650,
    variants: [
        {
            name: 'Christmas Eve', bulbs: [0xffe6bc, 0xffcc79, 0xfffaeb, 0xffd69a, 0xffb763],
            sky: 0xfff0d7, ground: 0xbb8360, ambient: .57, windowLight: 4, chairLight: 0xffc579,
            lower: 0xffce88, upper: 0xffdd97, treeGain: 1, candleGain: 1, halo: 1,
        },
        {
            name: 'Candlelight', bulbs: [0xff9a32, 0xffc775, 0xff821f],
            sky: 0xffad66, ground: 0xc15427, ambient: .15, windowLight: .65, chairLight: 0xff842d,
            lower: 0xff8826, upper: 0xffad50, treeGain: .46, candleGain: 1.65, halo: 1.65,
        },
        {
            name: 'Moonlit Snow', bulbs: [0x69daff, 0xc6faff, 0x658aff, 0xf0faff],
            sky: 0x89bdff, ground: 0x5764bf, ambient: .85, windowLight: 8, chairLight: 0x87bcff,
            lower: 0x57cbff, upper: 0x869aff, treeGain: 1.25, candleGain: .6, halo: .8,
        },
    ],
};

// Crossfade when switching audio source (seconds). Long enough to hear the
// default track fade out, short enough not to feel sluggish.
export const AUDIO_FADE_SECONDS = 0.4;

// Clamp frame gaps (tab refocus, GC stalls) to keep motion stable
export const MAX_DELTA_TIME = 0.05;

// Cap render resolution on high-DPI screens (mobile GPUs get the lower cap)
export const MAX_PIXEL_RATIO_DESKTOP = 2;
export const MAX_PIXEL_RATIO_MOBILE = 1.5;

export const CAMERA_FOV = 75;
export const CAMERA_NEAR = 0.1;
export const CAMERA_FAR = 1000;
export const CAMERA_Z = 3;

// Blob knobs a host may adjust per platform (the scene's `tuning`).
export const BLOB = {
    audioSensitivity: 1,    // scales everything the blob reacts to
};

export const BLOB_SHAPE = {
    detail: 31,             // cuts per edge of the icosahedron it starts as
    radius: .84,
    swell: .16,             // growth at full level
    glow: { radius: 4.4, behind: 2.6 },
    bend: .3,               // keeps the waves from reading as straight stripes
    responseSeconds: .07,   // how quickly the shape follows a band
    strengthSeconds: .25,   // how quickly the turning and the stars follow the overall level
    maxHeight: .72,         // most the waves may add up to
    // One wave per band. Heights are in e-folds of the radius (.1 is about 10%):
    // rest is the wave in silence, height what a full band adds.
    waves: [
        { band: 0, direction: [.3, 1, .2], frequency: 1.9, rest: .06, height: .25, speed: 2 },
        { band: 1, direction: [1, -.2, .5], frequency: 2.6, rest: .05, height: .24, speed: 2.5 },
        { band: 2, direction: [-.5, .4, 1], frequency: 3.6, rest: .03, height: .21, speed: 3.1 },
        { band: 3, direction: [.8, .9, -.4], frequency: 4.6, rest: .01, height: .15, speed: 3.6 },
        { band: 4, direction: [-1, .5, .7], frequency: 6.8, rest: 0, height: .045, speed: 4.6 },
        { band: 5, direction: [.2, -.7, 1], frequency: 9, rest: 0, height: .024, speed: 5.6 },
    ],
    // Rings sent out by beats, at most one per interval.
    ripples: { count: 2, height: .2, width: .3, speed: 3, fadeSeconds: .5, interval: .3 },
    stars: {
        count: 200, radius: 13, depth: 16, idleSpeed: .25, speed: 1.6,
        turnSpeed: .3,      // radians per second around the line of sight at full level, none in silence
        // A trail reaches back to where its star was this many seconds ago, so
        // louder music draws longer ones. light: its brightness next to the star.
        // fade: how steeply it dims along its length (1 is even).
        trail: { seconds: 1.1, segments: 5, easeSeconds: .3, light: .8, fade: 3 },
    },
    // Saved by position: add new ones at the end. low, mid and high colour the
    // surface from its dents to its peaks (pearl uses only mid); rim lights the
    // edges and the glow behind.
    variants: [
        { name: 'Default', surface: 'satin', low: '#3a1fd0', mid: '#ff3d9a', high: '#ffd84a', rim: '#6fd0ff' },
        { name: 'Ember', surface: 'satin', low: '#5a0f1e', mid: '#f0451c', high: '#ffc65a', rim: '#ff8a4a' },
        { name: 'Lagoon', surface: 'satin', low: '#0b2f7a', mid: '#0fa6b4', high: '#b6f7c1', rim: '#7fe9ff' },
        { name: 'Violet', surface: 'satin', low: '#2a1266', mid: '#8f45e8', high: '#ffb0e6', rim: '#b9a2ff' },
        { name: 'Monochrome', surface: 'satin', low: '#26282c', mid: '#8b9097', high: '#f4f5f7', rim: '#cfd6e0' },
        { name: 'Pearl', surface: 'pearl', low: '#cdcbd9', mid: '#cdcbd9', high: '#cdcbd9', rim: '#6fd0ff' },
        { name: 'Glass', surface: 'glass', low: '#3a1fd0', mid: '#ff3d9a', high: '#ffd84a', rim: '#6fd0ff' },
    ],
};

// Beat detection (spectral flux + adaptive threshold). Starting values;
// tuned by ear against real tracks.
export const BEAT_WINDOW_SECONDS = 1.0;
export const BEAT_MARGIN = 1.6;
export const BEAT_FLUX_FLOOR = 0.02;
export const BEAT_REFRACTORY_SECONDS = 0.12;

// Onset detail. The flux is measured in dB per log spaced sub band, so a rise is
// the same number of dB however loud the input is (a track 30 dB down detects the
// same beats).
export const BEAT_MIN_INTERVAL_SECONDS = 0.15;  // 400 beats per minute ceiling
export const BEAT_FLUX_LAG_SECONDS = 0.07;     // how far back the rise is measured from
export const BEAT_STATS_SECONDS = 1.5;         // adaptive threshold memory
export const BEAT_RISE_CAP_DB = 18;            // most one sub band may contribute
export const BEAT_MIN_FLUX_DB = 2;             // dB of rise always required, so steady sound never fires

// Beat debug pane: the top of its scrolling flux plot, in dB. The detector's
// flux is a mean of per sub band dB rises (the weights sum to 1) with each rise
// capped at BEAT_RISE_CAP_DB, so 18 dB is its hard maximum: a full broadband
// onset measures exactly that, a kick about 15, and a kick over a bass line
// about 14. The pane tops out at 16 so ordinary onsets stay near full height
// while the loudest frames clamp instead of drawing past the pane.
export const BEAT_FLUX_DISPLAY_MAX = 16;

// Tempo estimation: the flux envelope is resampled to TEMPO_RATE Hz over a
// TEMPO_SECONDS window and autocorrelated with a comb over the BPM range.
export const TEMPO_RATE = 100;
export const TEMPO_SECONDS = 8;
export const TEMPO_MIN_BPM = 60;
export const TEMPO_MAX_BPM = 200;
export const TEMPO_COMB_TEETH = 4;
export const TEMPO_INTERVAL_SECONDS = 1;

// Control state / drift
export const STORAGE_KEY = 'audioviz.control.v1';
// The chosen audio source lives under its own key: the start gate reads it before
// the app exists, to mark the remembered source primary.
export const AUDIO_STORAGE_KEY = 'audioviz.audio.v1';
export const DRIFT_DEFAULT_SPEED_SECONDS = 60;
export const DRIFT_SPEED_OPTIONS = [30, 60, 120];
export const DRIFT_SCOPES = ['visualizers', 'variants', 'both'];

// Mobile swipe
export const SWIPE_THRESHOLD_PX = 40;

// Witness Vault: a ray marched lattice of four-faced pillars.
export const WITNESS_VAULT = {
    cell: [7, 5.1, 7],          // pillar spacing and storey height
    fieldOfView: 64,            // degrees, vertical
    idleSpeed: 1.5,
    bassSpeed: 2.6,
    beatSpeed: 1.4,
    turnSpeed: 3.2,             // added while on the way to a turn, so it lands soon after the change
    climbChance: 0.3,           // share of the turns that go up or down a storey
    change: { bands: AUDIO_LEVELS, fastSeconds: 0.9, slowSeconds: 7, threshold: 0.16, cooldownSeconds: 5 },
    // Ray marching costs per pixel: cap how many are drawn, then scale up.
    quality: {
        desktop: { pixels: 1800000, steps: 110, range: 62 },
        mobile: { pixels: 420000, steps: 64, range: 45 },
        minScale: 0.45,
        slowFrameSeconds: 1/42,
    },
    // ramp: the stone from near to far. fog: what the distance dissolves into.
    variants: [
        {
            name: 'Carnelian', ramp: ['#c4161c', '#f0641e', '#f7b52c', '#86c95a', '#b9b4f2'],
            jewel: '#2438c8', fog: '#f4efff', light: '#fff0c8',
        },
        {
            name: 'Lapis', ramp: ['#1f3fc0', '#2f86d8', '#35c9bd', '#c8dc6a', '#ffb98e'],
            jewel: '#b01e5c', fog: '#fff0dc', light: '#dff4ff',
        },
    ],
};

// Name flash
export const NAME_FLASH_MS = 1600;

// Particle Dance: static head count and subdivisions along each curved wake.
export const PARTICLE_LOOM = {
    idleSpeed: .65,
    peakSpeed: 3.30,
    motionResponseSeconds: .38,
    cameraRadius: 2,
    desktop: { count: 1800, segments: 6 },
    mobile: { count: 700, segments: 4 },
    variants: [
        { name: 'Default', colors: ['#34e7d4', '#ff7965'], folds: 3, speed: 0.34 },
        { name: 'Nebula', colors: ['#8d80ff', '#ff70bc'], folds: 2, speed: 0.24 },
        { name: 'Fireflies', colors: ['#9de880', '#ffc757'], folds: 4, speed: 0.21 },
        { name: 'Ice', colors: ['#69a4ff', '#acf2fa'], folds: 5, speed: 0.29 },
        { name: 'Confetti', colors: ['#ff576d', '#ffcd40'], folds: 6, speed: 0.40 },
    ],
};

// Audio Tunnel: a raymarched fractal pipe. Distances are in world units; the
// pipe is about one unit in radius.
export const TUNNEL = {
    // Everything repeats after this distance, so the flight can wrap its position
    // and stay inside float precision. Each variant's stride must divide it.
    loop: 240,
    radius: 1.15,       // the open bore
    wall: 0.6,         // how deep the lattice goes before the outer shell
    viewDistance: 26,
    focal: 0.8,         // lower is wider

    // The bends: [cycles per loop, amplitude] summed for each axis.
    bendX: [[5, 2.6], [13, 0.5]],
    bendY: [[7, 1.8], [11, 0.5]],
    lookAhead: 3.5,

    // Flight: one stride per beat at the detected tempo.
    restingBpm: 80,     // until a tempo is found
    idleFlow: 0.02,     // share of full speed kept in silence: barely a drift
    fullFlow: 0.7,      // audio strength (0..1) that reaches full speed
    tempoResponseSeconds: 1.2,
    surge: 0.35,        // extra speed on a beat
    surgeSeconds: 0.22,

    // Band levels run away from the viewer down the pipe.
    historySamples: 64,
    historyRate: 60,    // samples per second

    // Band driven motion is eased so the far end of the pipe never whips around.
    motionSeconds: 0.45,

    desktop: { steps: 80, folds: 6, pixels: 1.4e6 },
    mobile: { steps: 52, folds: 5, pixels: 0.4e6 },
    // Resolution drops a notch when a second averages slower than this.
    slowFrameSeconds: 1 / 42,
    minQuality: 0.5,

    // petals: lobes pressed into the bore. cells: lattice pairs around the pipe. lace: fractal density. stride:
    // distance flown per beat, also the spacing of the arches. twist: corkscrew.
    variants: [
        { name: 'Default', colors: ['#ff1f8f', '#ff9a1f', '#12e6c8', '#5a2bff'], petals: 6, cells: 11, lace: 1.12, stride: 4, twist: 0.10 },
        { name: 'Hyperdrive', colors: ['#00d9ff', '#2447ff', '#ff00c8', '#8a4dff'], petals: 10, cells: 16, lace: 1.2, stride: 8, twist: 0.16 },
        { name: 'Slow Pulse', colors: ['#7cff00', '#00b3a4', '#6b1fff', '#ffd83d'], petals: 4, cells: 8, lace: 1.06, stride: 2, twist: 0.05 },
        { name: 'Emerald', colors: ['#00ff88', '#006e6a', '#d7ff5e', '#0aa2ff'], petals: 8, cells: 13, lace: 1.16, stride: 4, twist: -0.13 },
        { name: 'Crimson', colors: ['#ff1f2a', '#ff7a18', '#7a0bff', '#ff2f86'], petals: 5, cells: 9, lace: 1.09, stride: 5, twist: 0.2 },
    ],
};

// Fairy Dust: a gossamer mesh woven from grains, and the fairies that light it.
// Distances are in world units; a figure is about 2.5 units in radius.
export const FAIRY_DUST = {
    // The dust clock. It runs with the music, and everything that flies or falls is
    // timed by it, so quiet passages play in slow motion. Flight paths repeat after
    // `loop`, which `life` must divide.
    loop: 240,
    life: 6,            // how long a grain shed by a fairy lasts
    idleRate: 0.22,
    fullRate: 1.15,
    fullEnergy: 0.6,    // audio strength (0..1) that reaches full rate
    beatRate: 0.5,      // extra rate on a beat
    rateSeconds: 0.8,
    beatSeconds: 0.35,
    // Light answers the music at once, but whatever moves is eased into it.
    swellSeconds: 0.14, // a beat, as motion
    heardSeconds: 0.12, // the levels that run out through the mesh
    motionSeconds: 0.5, // the slow folding
    morphSeconds: 2.6,

    // Recent levels, newest first, per unit of the dust clock. Must outlast `life`.
    historySamples: 192,
    historyRate: 30,

    cameraDistance: 6.4,
    cameraFov: 45,

    // One fairy per entry: whole cycles per loop on x, y and z, then a phase.
    fairies: [[19, 29, 23, 0], [-23, 31, 17, 2.1], [17, -27, 29, 4.4]],
    reach: [3.1, 1.6, 2.0],

    desktop: { grains: 420000, trail: 9000, pixels: 2.4e6 },
    mobile: { grains: 80000, trail: 2600, pixels: 0.9e6 },
    // A GPU that cannot hold this frame time draws fewer grains.
    slowFrameSeconds: 1 / 42,
    minQuality: 0.3,

    // figure: index into figure() in shaders/FairyDust.js. unrest: how far turbulence folds the mesh.
    // threads: lines of the weave each way. exposure: evens out how densely the figures pile up.
    variants: [
        { name: 'Default', figure: 0, unrest: 1.0, threads: [190, 72], exposure: 2.8, colors: ['#2a6bff', '#12e0d0', '#ff3fa4', '#ffc46b'] },
        { name: 'Lotus', figure: 1, unrest: 0.05, threads: [168, 5000], exposure: 2.4, colors: ['#ff1f6b', '#8a2bff', '#ff8a5c', '#ffd9f0'] },
        { name: 'Stardust', figure: 2, unrest: 0.06, threads: [60, 120], exposure: 1.5, colors: ['#3d4bff', '#b04dff', '#ff6fb0', '#ffe3a8'] },
        { name: 'Fairy Ring', figure: 3, unrest: 0.24, threads: [320, 16], exposure: 1.2, colors: ['#00e07a', '#0aa5c8', '#c6ff4a', '#fff0b0'] },
        { name: 'Butterfly', figure: 4, unrest: 0.08, threads: [76, 9], exposure: 1.9, colors: ['#ff8a1f', '#ff2f7d', '#5a3bff', '#7fe9ff'] },
    ],
};

// Sunset Drive: a low-poly valley rolling toward a setting sun. Distances are in
// world units; the camera rides about 1.6 units above the valley floor.
export const SUNSET_DRIVE = {
    // The ground is a lattice that scrolls toward the camera one row at a time.
    // `wrap` rows after which the ground repeats, to keep floats precise; the
    // history and the noise periods divide it.
    wrap: 2048,
    historyRows: 512,
    spectrumColumns: 64,
    spectrumBins: [2, 420],     // FFT bins spread across the columns, log spaced
    spectrumRise: 9,            // per second: how fast a column climbs to a new level
    spectrumFall: 3,            // and how fast it sinks back

    halfWidth: 90,              // the ground runs from -halfWidth to +halfWidth
    nearZ: 4,                   // how far behind the camera the ground starts, in rows (even)
    valley: 3.2,                // half width of the flat floor
    rise: 4.5,                  // distance over which the slopes climb out of it
    peak: 7.5,                  // tallest of the ordinary mountains
    spectrumHeight: 9,          // how high the music can raise a ridge
    spectrumSpan: 34,           // distance from the valley edge that the spectrum covers
    contourSeconds: 2.4,        // compare new ground with the last few seconds of music

    // The valley floor wanders left and right with the ground, and the camera
    // steers by it, so the drive slaloms down the valley instead of climbing the
    // slopes that grow on either side. Periods are in ground rows and must divide
    // `wrap`. Landmarks are [centre row, half length in rows, offset or direction].
    slalom: {
        amplitude: 18,
        periods: [1024, 512],
        weights: [0.64, 0.36],
        phase: 1.7,
        forks: [[196, 112, 10], [810, 144, 13], [1470, 122, 11]],
        sweeps: [[584, 82, 16], [1256, 90, -16]],
        swerves: [[452, 49, -1], [1110, 56, 1], [1820, 48, -1]],
        dodge: 5.8,
        rockHeight: 6,
        rockRadius: 2.3,
        rockApproach: [22, 42],
        narrowWidth: 1.7,
        lookAhead: 26,
        steer: 0.68,            // part of the bend to follow with the gaze
        bank: 0.005,
        maxBank: 0.06,
    },

    cameraHeight: 1.6,
    cameraFov: 62,              // vertical, widened on a tall screen
    idleSpeed: 6,               // ground speed in silence; the drive tops out at 36
    bassSpeed: 18,
    beatSpeed: 12,
    speedSeconds: 0.5,
    bandSeconds: 0.15,
    pulseSeconds: 0.35,

    // Beat shockwaves start at the horizon and run in toward the camera.
    waveSpeed: 55,
    waveSeconds: 2.4,
    waveLift: 0.28,

    // Shooting stars on the bigger beats.
    meteorStrength: 0.75,
    meteorCooldown: 3.5,
    meteorSeconds: 0.9,

    // The sun, in radians above the horizon and across.
    sunElevation: 0.11,
    sunRadius: 0.17,

    // Thin spokes out of the sun, like the rays of the rising sun flag. They turn
    // with the mids: `spin` turns per second in silence, `spinMid` more at full.
    rays: {
        spokes: 16,
        width: 0.035,           // of one spoke's share of the circle
        spin: 0.015,
        spinMid: 0.06,
        reach: 0.3,             // radians the rays fade out over
        lift: 1.1,
    },

    // World-space clouds, highest to lowest: base altitude, block height,
    // block width and sideways speed. Only the lowest three cross the sun's face.
    cloudsBehindSun: 8,
    clouds: [
        [117, 3.8, 6.5, 1.0],
        [105, 3.8, 6.5, 1.25],
        [93, 3.8, 6.5, 1.5],
        [81, 3.8, 6.5, 1.75],
        [69, 3.8, 6.5, 2.0],
        [57, 3.8, 6.5, 2.25],
        [45, 3.8, 6.5, 2.5],
        [33, 3.5, 6.0, 3.5],
        [24, 3.2, 5.5, 4.5],
        [17, 3.0, 5.0, 5.5],
        [12, 2.8, 4.5, 6.5],
    ],
    cloudWind: 14,              // extra world units per second at a band's peak
    cloudTotalMix: 0.35,        // share of density driven by overall signal strength
    cloudScale: [0.65, 1],      // block scale at spawn, quiet to loud
    cloudLifetime: [7, 11],     // seconds before a bank retires
    cloudSpawnInterval: 0.8,    // seconds between attempts for a vacant spot
    cloudEdgeSeconds: 0.08,     // time to trace one edge, reversed at retirement
    cloudStagger: 2,            // start the next block after this many edges
    cloudDepth: 0.85,           // depth of a block as a share of its width
    cloudRange: 260,            // half the width of the repeating cloud field
    cloudDistance: [165, 215],  // world units ahead, beyond the terrain even at the nearest corner
    cloudBanks: 5,              // maximum per layer, spread across the horizon

    // cell: the lattice spacing (halfWidth / cell must come out even). rows: how
    // far the ground reaches, which must stay under historyRows.
    desktop: { cell: 0.5, rows: 300, pixels: 2.4e6 },
    mobile: { cell: 0.9, rows: 160, pixels: 0.9e6 },
    fog: [0.3, 0.95],           // where the haze starts and closes, as shares of the reach
    slowFrameSeconds: 1 / 42,
    minScale: 0.5,

    // sky: top, middle, horizon. sun: top, bottom. glow: the haze on the horizon.
    // cloud: shadow on the boxes and contrast for wires crossing the sun.
    variants: [
        {
            name: 'Outrun', sky: ['#2a0a5e', '#8a1c8c', '#ff2a4a'], sun: ['#ffd85a', '#ff4f7a'],
            glow: '#ff3050', line: '#ff3fd8', hot: '#7ff6ff', fill: ['#1b0830', '#5a1446'],
            cloud: '#3a0f48',
        },
        {
            name: 'Vaporwave', sky: ['#1a1446', '#5b4bc4', '#ff8ac2'], sun: ['#ffe27a', '#ff5fa8'],
            glow: '#ff9ad0', line: '#3ff2ff', hot: '#ffe36b', fill: ['#120c34', '#2d2a78'],
            cloud: '#45307e',
        },
        {
            name: 'Ember', sky: ['#0b0406', '#4a0b12', '#ff5a1a'], sun: ['#ffcf6a', '#ff5a14'],
            glow: '#ff4a10', line: '#ff8a1f', hot: '#ffe8a0', fill: ['#120405', '#3a0c0a'],
            cloud: '#2a0a0c',
        },
        {
            name: 'Glacier', sky: ['#020a24', '#0f3a78', '#3fd2ff'], sun: ['#c4f0ff', '#5fb4ff'],
            glow: '#4fe0ff', line: '#5fa8ff', hot: '#d6fbff', fill: ['#030a1e', '#0c2a52'],
            cloud: '#0c1f46',
        },
    ],
};
