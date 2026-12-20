/*
    PolyworldExtras.js - the flock, trees and lanterns over the faceted map.
    Each stands on or flies above the same moving ground the terrain shader
    draws, so they share its breeze, beat fronts and lantern light.

    Copyright © 2021 Anthony Stellato
*/

import { groundRipple, nightLight } from './Polyworld.js';

const common = /* glsl */`
    #define TAU 6.28318530718
    uniform float uFlow;
    uniform vec3 uBands;
    uniform vec2 uWind;
    uniform sampler2D uShadow;
    varying vec3 vPoint;
    varying vec3 vColor;
    varying float vGlow;
    varying float vShade;
`;

const helpers = /* glsl */`
    ${groundRipple}

    // The nearest copy of a map point, so instances follow the camera
    // around the repeating map the same way the tiles do.
    vec2 aroundCamera(vec2 xz) {
        return cameraPosition.xz + nearestCopy(xz - cameraPosition.xz);
    }

    float breezeAt(vec2 xz) {
        vec2 uv = xz * (TAU / MAP_SIZE);
        return sin(dot(uv,vec2(8.,5.)) + uFlow*.68) + .6*sin(dot(uv,vec2(-7.,14.)) + uFlow*.83);
    }

    float textureWaveAt(vec2 xz) {
        vec2 uv = xz * (TAU / MAP_SIZE);
        return sin(dot(uv,vec2(28.,13.)) + uFlow*1.6) + .5*cos(dot(uv,vec2(-37.,33.)) + uFlow);
    }

    // The same lift the terrain shader gives a grass triangle.
    float landLift(vec2 xz, float coast) {
        float breeze = breezeAt(xz), hill = smoothstep(.1,5.,coast);
        return .13*breeze + hill*(1.17 + .39*breeze + .12*textureWaveAt(xz)) + ripple(xz)*WAVE_HEIGHT;
    }

    float cloudShade(vec2 xz) {
        return smoothstep(.16,.5,texture2D(uShadow,(xz-uWind+vec2(-2.,1.5))/MAP_SIZE).r);
    }

    // Model space faces -z. Roll about the length, then turn to the heading.
    vec3 orient(vec3 p, float yaw, float roll) {
        float cr = cos(roll), sr = sin(roll);
        p.xy = vec2(cr*p.x - sr*p.y, sr*p.x + cr*p.y);
        float cy = cos(yaw), sy = sin(yaw);
        return vec3(cy*p.x - sy*p.z, p.y, sy*p.x + cy*p.z);
    }

    void finish(vec3 p) {
        vPoint = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    }

    void hide() {
        gl_Position = vec4(2.,2.,2.,1.);
    }
`;

// xyz = position, w unused; pose = yaw, roll, wing phase.
const flockVertex = /* glsl */`
    ${common}
    ${helpers}
    attribute vec3 aPosition;
    attribute vec3 aPose;
    attribute float wing;
    uniform float uFlap, uFlapAmount;
    uniform vec3 cloud, shade;

    void main() {
        vec3 p = position;
        float stroke = sin(uFlap*TAU + aPose.z);
        float reach = abs(wing);
        p.y += reach*reach*uFlapAmount*.3*stroke;
        p.x *= 1. - .2*reach*uFlapAmount*abs(stroke);
        p = orient(p, aPose.x, aPose.y) + aPosition;
        vColor = mix(cloud, shade, .15 + .35*reach*(.5 - .5*stroke));
        vGlow = 0.;
        vShade = 0.;
        finish(p);
    }
`;

// centre = map x, z, terrace; seed = growth threshold, turn, size.
const groveVertex = /* glsl */`
    ${common}
    ${helpers}
    attribute vec3 aCenter;
    attribute float aCoast;
    attribute vec3 aSeed;
    uniform float uGrowth, uPulse;
    uniform vec3 grove, grass, sunlit;

    void main() {
        float growth = smoothstep(aSeed.x - .1, aSeed.x + .1, uGrowth);
        if (growth == 0.) {
            hide();
            return;
        }
        vec2 center = aroundCamera(aCenter.xy);
        float height = position.y;
        vec3 p = position * aSeed.z * vec3(1., growth*(1. + .3*uPulse), 1.) * growth;
        // Sway with the same breeze that rolls the grass.
        float breeze = breezeAt(center);
        p.xz += vec2(.025,.016) * breeze * height * height;
        p = orient(p, aSeed.y, 0.);
        p.xz += center;
        p.y += aCenter.z + landLift(center, aCoast) - .05;
        float top = smoothstep(.2, 1.7, height);
        vColor = mix(grove*.8, mix(grass, sunlit, .3), top);
        vGlow = 0.;
        vShade = cloudShade(center);
        finish(p);
    }
`;

// lantern = map x, height, z, life (0..1, 0 = idle); aSeed = flicker phase.
const lanternVertex = /* glsl */`
    ${common}
    ${helpers}
    attribute vec4 aLantern;
    attribute float aSeed;
    uniform vec3 lantern;

    void main() {
        float life = aLantern.w;
        if (life <= 0.) {
            hide();
            return;
        }
        float fade = smoothstep(0., .06, life) * (1. - smoothstep(.65, 1., life));
        vec2 center = aroundCamera(aLantern.xz);
        vec3 p = position * (.55 + .45*fade);
        p = orient(p, aSeed*TAU + uFlow*.4, 0.);
        p.xz += center;
        p.y += aLantern.y;
        vColor = lantern;
        float flicker = 1. + .35*uBands.z*sin(uFlow*9. + aSeed*40.);
        vGlow = 2.4 * fade * flicker;
        vShade = 0.;
        finish(p);
    }
`;

// shaft = map x, z where its axis crosses y = 0, radius, brightness.
// A unit tube, stretched from below the lowest terrace to above the clouds.
const moonVertex = /* glsl */`
    #define TAU 6.28318530718
    attribute vec4 aShaft;
    uniform float night;
    varying vec3 vPoint;
    varying float vAlong;
    varying float vBright;
    const vec2 moonSlant = vec2(-.46, -.42) / .78;
    ${groundRipple}

    void main() {
        if (night == 0. || aShaft.w == 0.) {
            gl_Position = vec4(2.,2.,2.,1.);
            return;
        }
        float y = mix(-5., MOON_TOP, position.y);
        vec2 axis = cameraPosition.xz + nearestCopy(aShaft.xy - cameraPosition.xz);
        vec3 p = vec3(axis + moonSlant*y + position.xz*aShaft.z, y).xzy;
        vPoint = p;
        vAlong = position.y;
        vBright = aShaft.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    }
`;

const moonFragment = /* glsl */`
    uniform vec3 moon;
    uniform float night, uFlow;
    varying vec3 vPoint;
    varying float vAlong;
    varying float vBright;

    void main() {
        // Brightest through the middle of the beam, where it is thickest.
        vec3 n = normalize(cross(dFdx(vPoint),dFdy(vPoint)));
        float facing = abs(dot(n, normalize(cameraPosition - vPoint)));
        // Fade out toward the camera end, so it never ends in a hard rim.
        float ends = smoothstep(0., .25, vAlong) * (1. - smoothstep(.45, 1., vAlong));
        float motes = .85 + .15*sin(vPoint.y*3. + vPoint.x*2. + uFlow*1.3);
        gl_FragColor = vec4(moon * (MOON_BEAM*night*vBright*facing*facing*facing*ends*motes), 1.);
    }
`;

const extrasFragment = /* glsl */`
    ${common}
    uniform vec3 haze;

    ${nightLight}

    void main() {
        vec3 n = normalize(cross(dFdx(vPoint),dFdy(vPoint)));
        vec3 sun = normalize(vec3(-.46, .78, -.42));
        float tilt = dot(n,sun);
        vec3 color = vColor*(.58 + .62*max(tilt,-.2));
        color *= mix(vec3(1.),vec3(.46,.61,.8),vShade);
        // Lanterns light the trees and the undersides of the birds, not themselves.
        if (vGlow == 0.) color = nightLight(color, vPoint, n);
        color += vColor*vGlow;
        float depth = length(cameraPosition-vPoint);
        color = mix(color,haze,.37*smoothstep(21.,58.,depth)*(1.-min(vGlow,1.)));
        gl_FragColor = vec4(color,1.);
    }
`;

export { flockVertex, groveVertex, lanternVertex, moonVertex, moonFragment, extrasFragment };
