/*
    WitnessFace.js - the carved face, baked into a height map.

    The vault is ray marched and looks this surface up at every step, so the
    sculpting is done once here and costs the shader a single texture fetch.
    Each texel is the distance from the pillar's axis to the skin, measured
    along the way the face looks. u runs from the middle of the face (0) to the
    crease where it meets its neighbour (1); the other half is its mirror image.

    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';

const FACE_BOTTOM = -1.5;
const FACE_TOP = 1.3;

const { smoothstep, lerp } = THREE.MathUtils;

function mound(x, y, width, height) {
    return Math.exp(-((x/width)**2+(y/height)**2));
}

function facialRelief(x, y) {
    const eyeX = x-0.42;
    const eyeY = y-0.20-0.12*eyeX;
    const lid = Math.abs(eyeY)/0.12+(eyeX/0.28)**2;
    const brow = 0.15*mound(x-0.36,y-0.43+0.28*eyeX*eyeX,0.36,0.085);
    const orbit = -0.25*mound(eyeX,eyeY,0.31,0.19)
        + 0.17*mound(eyeX,eyeY,0.21,0.12)
        + 0.055*Math.exp(-6*(lid-1)**2);
    const nose = 0.15*mound(x,y-0.16,0.10,0.36)
        + 0.32*mound(x,y+0.20,0.125,0.18)
        + 0.17*mound(x-0.15,y+0.26,0.075,0.075);
    const cheek = 0.10*mound(x-0.62,y+0.04,0.22,0.15)
        - 0.10*mound(x-0.52,y+0.42,0.15,0.22);
    const mouth = 0.07*mound(x,y+0.60,0.34,0.20)
        + 0.10*mound(x-0.09,y+0.53,0.16,0.045)
        + 0.13*mound(x,y+0.665,0.22,0.06)
        - 0.07*mound(x,y+0.595,0.30,0.018);
    const chin = 0.15*mound(x,y+0.90,0.25,0.12);
    return brow+orbit+nose+cheek+mouth+chin;
}

/** Distance from the axis to the skin at u across the face and height y. */
function faceDepth(u, y) {
    let skull = 1.10/(1+(1.14*u)**2.6)**(1/2.6);
    // Narrow the jaw, and cut a groove where two faces share a cheek.
    skull *= 1-0.20*u*smoothstep(-y,0.25,1.0)-0.16*smoothstep(u,0.80,1);
    const x = u*skull;
    const skin = skull+facialRelief(x,y);
    const jaw = smoothstep(y,-1.18+0.20*u*u,-1.00+0.34*u*u);
    const crown = smoothstep(y,0.50,0.95);
    return lerp(lerp(0.52,skin,jaw),0.55,crown);
}

function buildFaceMap(width = 128, height = 320) {
    const data = new Uint16Array(width*height);
    for (let row = 0; row < height; row++) {
        const y = lerp(FACE_BOTTOM,FACE_TOP,(row+0.5)/height);
        for (let column = 0; column < width; column++) {
            data[row*width+column] = THREE.DataUtils.toHalfFloat(faceDepth((column+0.5)/width,y));
        }
    }
    const map = new THREE.DataTexture(data,width,height,THREE.RedFormat,THREE.HalfFloatType);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
}

export { buildFaceMap, faceDepth, FACE_BOTTOM, FACE_TOP };
