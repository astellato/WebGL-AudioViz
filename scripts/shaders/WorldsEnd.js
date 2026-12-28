/*
    WorldsEnd.js - a folded net round a black sphere, drawn in ink.

    One surface of rings and columns. Near the sphere it is a closed net of
    pleats. Farther out the net comes unstitched: its struts part, some rings
    go, and what stays are loose chevrons and rungs on a spiral. The faces are
    filled with the background, so folds hide what is behind them.

    `position` carries grid coordinates, not a place: ring, angle, column.

    Copyright © 2021 Anthony Stellato
*/

const netVertex = /* glsl */`
uniform highp sampler2D uHistory;
uniform float uNewest;
uniform float uShift;
uniform float uFlow;
uniform float uTurn[RING_LINES];
uniform float uLoose;
uniform float uRelief;
uniform vec2 uTwist;
attribute vec4 fold;        // zigzag of the net, of the chevron; place along its chevron; arm height
attribute float stride;
varying vec2 vGrid;
varying float vAlong;
varying float vStride;
varying float vLoose;
varying float vHeard;
varying float vReach;

// The sound that has got this far: a band's level, and the beat.
float row(float back, float channel) {
    return texelFetch(uHistory, ivec2(int(channel), int(mod(back, SAMPLES))), 0).r;
}
vec2 heard(float band, float delay) {
    float at = uNewest - 1. - delay;
    float low = floor(at), t = at - low;
    float b = min(floor(band), BANDS - 2.);
    vec2 levels = mix(vec2(row(low, b), row(low, b + 1.)), vec2(row(low + 1., b), row(low + 1., b + 1.)), t);
    return vec2(mix(levels.x, levels.y, band - b), mix(row(low, BANDS), row(low + 1., BANDS), t));
}

void main() {
    float ring = position.x, s = ring + uFlow;
    float reach = s/RINGS;
    // Bass on one side of the sphere, treble on the other, with no seam.
    float band = (BANDS - 1.)*abs(position.y/3.14159265 - 1.);
    vec2 sound = heard(band, s*DELAY);

    float loose = smoothstep(.12, .62, reach + .16*(sound.x - .4) + uLoose);
    // Even rings are the ridges, as those are what the coarser arms keep.
    float ridge = 1. - 2.*mod(ring - uShift, 2.);

    float out_ = GROWTH*(s + mix(NEAR_ZIG*fold.x, FAR_ZIG*fold.y, loose));
    float r = START*exp(out_);
    float cell = r*GROWTH;
    float angle = position.y + uTurn[int(ring + .5)] + uTwist.x*out_ + uTwist.y*out_*out_;
    float height = SURFACE(r);
    height += cell*ridge*mix(.7, .25, loose)*(.55 + .9*sound.x);
    height += cell*(loose*uRelief*fold.w*(.7 + .6*sound.x) + .55*sound.y);

    vGrid = vec2(ring, position.z);
    vAlong = fold.z;
    vStride = stride;
    vLoose = loose;
    vHeard = clamp(.75*sound.x + .6*sound.y, 0., 1.);
    vReach = reach;
    gl_Position = projectionMatrix*modelViewMatrix*vec4(r*cos(angle), height, r*sin(angle), 1.);
}
`;

const netFragment = /* glsl */`
uniform vec3 paper;
uniform vec3 ink;
uniform float uPen;
uniform float uShift;
uniform float uStroke;
uniform float uQuiet;
varying vec2 vGrid;
varying float vAlong;
varying float vStride;
varying float vLoose;
varying float vHeard;
varying float vReach;

// A line at every whole number, at least a pen wide. Where lines crowd closer
// than the pixels can show, their even grey instead of a shimmer.
float line(float at, float perPixel, float stroke) {
    float width = max(uPen, stroke/perPixel);
    float away = abs(at - floor(at + .5))/perPixel;
    float drawn = 1. - smoothstep(width - .5, width + .5, away);
    return mix(drawn, min(.4, 2.*width*perPixel), smoothstep(.2, .45, perPixel));
}

void main() {
    vec2 perPixel = max(vec2(length(vec2(dFdx(vGrid.x), dFdy(vGrid.x))),
                             length(vec2(dFdx(vGrid.y), dFdy(vGrid.y)))), vec2(1e-6));
    float stroke = uStroke*vLoose*(.6 + .8*vHeard);

    // Struts part in the middle and draw back to the rings.
    float between = abs(fract(vGrid.x) - .5);
    float strut = step(1.15*vLoose - .02, between)*line(vGrid.y, perPixel.y, stroke);

    // Rings break where one chevron ends and the next begins. Coarser arms
    // keep only every few rings; the rest are cut away entirely.
    float id = floor(vGrid.x + .5) - uShift;
    float dropped = step(.5, mod(id, vStride));
    float cut = vLoose*mix(.16, 1.3, dropped);
    float whole = step(.5*cut, .5 - abs(fract(vAlong) - .5) + 1e-4);
    float rung = whole*line(vGrid.x, perPixel.x, stroke);

    float shown = max(strut, rung)*mix(uQuiet, 1., vHeard)*(1. - smoothstep(.6, .97, vReach));
    gl_FragColor = vec4(mix(paper, ink, shown), 1.);
}
`;

const orbVertex = /* glsl */`
varying vec3 vNormal;
varying vec3 vToEye;
void main() {
    vec4 view = modelViewMatrix*vec4(position, 1.);
    vNormal = normalMatrix*normal;
    vToEye = -view.xyz;
    gl_Position = projectionMatrix*view;
}
`;

// Black, with a hairline where it turns away from the eye.
const orbFragment = /* glsl */`
uniform vec3 orb;
uniform vec3 ink;
uniform float uPen;
varying vec3 vNormal;
varying vec3 vToEye;
void main() {
    float facing = dot(normalize(vNormal), normalize(vToEye));
    float out_ = sqrt(max(0., 1. - facing*facing));
    float away = (1. - out_)/max(length(vec2(dFdx(out_), dFdy(out_))), 1e-6);
    gl_FragColor = vec4(mix(orb, ink, 1. - smoothstep(uPen, uPen + 1., away)), 1.);
}
`;

export { netVertex, netFragment, orbVertex, orbFragment };
