/*
    RectGroove.js - boxes drawn as outlines that hide what is behind them.

    Each face is filled with the background and inked along its edges. The ink
    is measured in pixels, so near and far boxes get the same pen.

    Copyright © 2021 Anthony Stellato
*/

const grooveVertex = /* glsl */`
attribute vec3 center;
attribute vec3 halfSize;
attribute float glow;
varying vec2 vFace;
varying vec2 vHalf;
varying float vHeight;
varying float vGlow;
varying float vDepth;

void main() {
    vec3 p = position*halfSize;
    vec3 n = abs(normal);
    // The two directions across this face.
    vFace = n.x > .5 ? p.yz : n.y > .5 ? p.xz : p.xy;
    vHalf = n.x > .5 ? halfSize.yz : n.y > .5 ? halfSize.xz : halfSize.xy;
    p += center;
    vHeight = p.y;
    vGlow = glow;
    vec4 view = modelViewMatrix*vec4(p, 1.);
    vDepth = -view.z;
    gl_Position = projectionMatrix*view;
}
`;

const grooveFragment = /* glsl */`
uniform vec3 low;
uniform vec3 mid;
uniform vec3 high;
uniform vec3 hot;
uniform vec3 paper;
uniform float uPen;
uniform vec2 uDepth;
varying vec2 vFace;
varying vec2 vHalf;
varying float vHeight;
varying float vGlow;
varying float vDepth;

void main() {
    vec2 perPixel = vec2(length(vec2(dFdx(vFace.x), dFdy(vFace.x))), length(vec2(dFdx(vFace.y), dFdy(vFace.y))));
    vec2 edge = (vHalf - abs(vFace))/max(perPixel, vec2(1e-6));
    float ink = 1. - smoothstep(uPen-.5, uPen+.5, min(edge.x, edge.y));
    float rise = clamp(vHeight/EXTENT*2., -1., 1.);
    vec3 color = mix(mid, rise < 0. ? low : high, smoothstep(0., 1., abs(rise)));
    color = mix(color, hot, .4*vGlow*vGlow);
    float near = 1. - smoothstep(uDepth.x, uDepth.y, vDepth);
    color *= (.55 + .95*vGlow)*mix(.3, 1., near);
    gl_FragColor = vec4(mix(paper, color, ink), 1.);
}
`;

export { grooveVertex, grooveFragment };
