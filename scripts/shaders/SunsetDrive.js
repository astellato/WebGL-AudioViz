/*
    SunsetDrive.js - shaders for the Sunset Drive scene.

    The terrain is a dense lattice of triangles whose vertices are lifted by
    noise, by the spectrum history and by beat shockwaves; the fragment shader
    draws the triangle edges itself, so the mesh needs no wireframe pass. The
    valley floor wanders with the ground, which is the path the camera steers
    down. The sky is one full screen quad: gradient, stars, a shooting star, a
    whole sun with its corona, its turning rays and heat shimmer, and the small
    cloud banks sliding across it in solid blocks. The finish pass adds the
    scanlines and the beat's colour split.

    Copyright © 2021 Anthony Stellato
*/

import { SUNSET_DRIVE as drive } from '../config.js';

const float = (value) => Number(value).toFixed(4);

// Dave Hoskins' hash: no sin(), so it holds up on mobile GPUs.
const noise = /* glsl */`
    float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
    }
    float vnoise(vec2 x, float period) {
        vec2 i = floor(x);
        vec2 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(mod(i, period));
        float b = hash(mod(i + vec2(1.0, 0.0), period));
        float c = hash(mod(i + vec2(0.0, 1.0), period));
        float d = hash(mod(i + vec2(1.0, 1.0), period));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
`;

const colorUniforms = /* glsl */`
    uniform vec3 uSkyTop, uSkyMid, uHorizon, uGlow;
    uniform vec3 uSunTop, uSunBottom;
    uniform vec3 uLine, uHot, uFillLow, uFillHigh;
    uniform vec3 uCloudShade;
    uniform float uSunElevation, uSunRadius;
    uniform float uTime, uBass, uMid, uHigh, uPulse;
`;

const terrainVertex = /* glsl */`
    #define WRAP ${float(drive.wrap)}
    #define ROWS ${float(drive.historyRows)}
    #define COLUMNS ${float(drive.spectrumColumns)}
    #define VALLEY ${float(drive.valley)}
    #define RISE ${float(drive.rise)}
    #define PEAK ${float(drive.peak)}
    #define HALF_WIDTH ${float(drive.halfWidth)}
    #define SPECTRUM_HEIGHT ${float(drive.spectrumHeight)}
    #define SPECTRUM_SPAN ${float(drive.spectrumSpan)}
    #define WAVE_LIFT ${float(drive.waveLift)}
    #define TAU 6.2831853
    #define ROAD_AMPLITUDE ${float(drive.slalom.amplitude)}
    #define ROAD_WEIGHT_A ${float(drive.slalom.weights[0])}
    #define ROAD_WEIGHT_B ${float(drive.slalom.weights[1])}
    #define ROAD_PERIOD_A ${float(drive.slalom.periods[0])}
    #define ROAD_PERIOD_B ${float(drive.slalom.periods[1])}
    #define ROAD_PHASE ${float(drive.slalom.phase)}

    uniform sampler2D uHistory;
    uniform float uScroll, uShift, uCell, uSwell;
    uniform vec4 uWaveZ, uWaveAmp;

    varying vec3 vWorld;
    varying vec2 vLattice;
    varying float vSpectrum, vWave, vSlope;

    ${noise}

    // Where the middle of the valley floor sits at a ground row. roadCenter() in
    // SunsetDriveScene.js walks the same curve, which is what the camera steers by.
    float roadCenter(float row) {
        return ROAD_AMPLITUDE * (ROAD_WEIGHT_A * sin(TAU * row / ROAD_PERIOD_A)
            + ROAD_WEIGHT_B * sin(TAU * row / ROAD_PERIOD_B + ROAD_PHASE));
    }

    void main() {
        // The mesh only ever moves by a fraction of two rows, so every vertex sits on
        // a lattice point of the ground and the facets never swim.
        float z = position.z + uShift;
        float ground = z - uScroll;
        float row = floor(-ground / uCell + 0.5);
        vec2 lattice = vec2(floor(position.x / uCell + 0.5), mod(row, WRAP));

        float side = abs(position.x - roadCenter(row));
        float slope = smoothstep(VALLEY, VALLEY + RISE, side);
        float grow = 0.45 + 0.55 * smoothstep(VALLEY, HALF_WIDTH * 0.5, side);
        float jag = hash(lattice + 0.5);
        float hills = 0.65 * vnoise(lattice * 0.125, WRAP * 0.125) + 0.35 * vnoise(lattice * 0.25 + 7.0, WRAP * 0.25);
        float height = PEAK * grow * slope * (0.2 + 0.55 * hills + 0.3 * jag) * (1.0 + 0.35 * uSwell);

        // The music is written in at the horizon and rolls in with the ground.
        float column = clamp((side - VALLEY) / SPECTRUM_SPAN, 0.0, 1.0);
        float level = texture2D(uHistory, vec2((column * (COLUMNS - 1.0) + 0.5) / COLUMNS, (mod(row, ROWS) + 0.5) / ROWS)).r;
        height += SPECTRUM_HEIGHT * slope * pow(level, 1.5) * (0.55 + 0.45 * jag);

        float wave = 0.0;
        for (int i = 0; i < 4; i++) {
            float dz = z - uWaveZ[i];
            wave += uWaveAmp[i] * exp(-dz * dz * 0.06);
        }
        height += WAVE_LIFT * wave * (0.3 + slope);

        vWorld = vec3(position.x, height, z);
        vLattice = vec2(position.x / uCell, -ground / uCell);
        vSpectrum = level;
        vWave = wave;
        vSlope = slope;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }
`;

const terrainFragment = /* glsl */`
    #define PEAK ${float(drive.peak)}
    #define SPECTRUM_HEIGHT ${float(drive.spectrumHeight)}

    uniform vec3 uEye;
    uniform float uFogNear, uFogFar;
    ${colorUniforms}

    varying vec3 vWorld;
    varying vec2 vLattice;
    varying float vSpectrum, vWave, vSlope;

    void main() {
        vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        if (normal.y < 0.0) normal = -normal;

        // Distance in pixels to the nearest edge of the triangle. The diagonal of each
        // cell alternates like a checkerboard, matching how the mesh was split.
        vec2 f = fract(vLattice);
        vec2 cell = floor(vLattice);
        bool even = mod(cell.x + cell.y, 2.0) < 0.5;
        vec2 width = fwidth(vLattice);
        float across = min(f.x, 1.0 - f.x) / max(width.x, 1e-4);
        float along = min(f.y, 1.0 - f.y) / max(width.y, 1e-4);
        float diagonal = even
            ? abs(f.x - f.y) / max(fwidth(vLattice.x - vLattice.y), 1e-4)
            : abs(f.x + f.y - 1.0) / max(fwidth(vLattice.x + vLattice.y), 1e-4);
        float edge = min(min(across, along), diagonal);
        float core = 1.0 - smoothstep(0.3, 1.0 + 0.8 * uPulse, edge);
        float halo = 0.12 * exp(-0.5 * edge);
        // Where the cells shrink to a few pixels, the lines would only shimmer: let them
        // melt into an even glow instead.
        float spread = max(width.x, width.y);
        float crowd = smoothstep(0.35, 0.85, spread);
        // Fade to the share of the cell the lines would cover, so the far floor keeps its glow.
        float line = mix(core + halo, min(0.55, 2.6 * spread), crowd);

        vec3 sun = normalize(vec3(0.0, sin(uSunElevation), -cos(uSunElevation)));
        float facing = max(dot(normal, sun), 0.0);
        vec3 col = mix(uFillLow, uFillHigh, clamp(vWorld.y / (PEAK + 0.5 * SPECTRUM_HEIGHT), 0.0, 1.0));
        col *= 0.4 + 0.6 * facing;
        col += uGlow * pow(facing, 6.0) * 0.18 * vSlope;

        vec3 lineColor = mix(uLine, uHot, clamp(1.3 * vSpectrum * vSlope + 0.9 * vWave, 0.0, 1.0));
        col += lineColor * line * (0.85 + 0.5 * uMid + 1.6 * vWave);

        // The sun's reflection on the wet floor of the valley, rippled and drawn out.
        vec3 view = normalize(vWorld - uEye);
        vec3 ripple = normalize(vec3(0.03 * sin(vWorld.z * 3.1 + uTime * 2.3), 1.0, 0.02 * sin(vWorld.x * 5.0 - uTime * 1.3)));
        vec3 bounce = reflect(view, ripple);
        vec2 offset = vec2(atan(bounce.x, -bounce.z), 0.5 * (asin(clamp(bounce.y, -1.0, 1.0)) - uSunElevation));
        float mirror = 1.0 - smoothstep(0.8 * uSunRadius, 1.25 * uSunRadius, length(offset));
        float range = length(vWorld - uEye);
        mirror *= (1.0 - smoothstep(0.0, 0.35, vSlope)) * exp(-0.012 * range);
        mirror *= 0.75 + 0.25 * sin(vWorld.z * 6.0 + uTime * 3.0);
        col += mix(uSunBottom, uSunTop, 0.35) * mirror * 0.5;

        float fog = smoothstep(uFogNear, uFogFar, range);
        col = mix(col, uHorizon, fog);
        col += uGlow * fog * fog * (0.35 + 0.3 * uBass);
        gl_FragColor = vec4(col, 1.0);
    }
`;

// The sky sits on the far plane and is drawn after the terrain, so the depth
// test skips every pixel the ground already covers.
const skyVertex = /* glsl */`
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 1.0, 1.0);
    }
`;

const finishVertex = /* glsl */`
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const skyFragment = /* glsl */`
    #define CLOUDS ${drive.clouds.length}
    #define CLOUD_BLOCK ${float(drive.cloudBlock)}
    #define SUN_GAP ${float(drive.sunGap)}
    #define SUN_CROSS ${float(drive.sunCross)}
    #define TAU 6.2831853
    #define RAY_SPOKES ${float(drive.rays.spokes)}
    #define RAY_WIDTH ${float(drive.rays.width)}
    #define RAY_REACH ${float(drive.rays.reach)}
    #define RAY_LIFT ${float(drive.rays.lift)}

    uniform mat3 uView;
    uniform vec2 uLens;
    uniform float uDrift, uRays;
    uniform vec4 uClouds[CLOUDS];
    uniform vec4 uMeteor;   // start across, start up, heading, progress (negative: none)
    ${colorUniforms}

    varying vec2 vUv;

    ${noise}

    void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec3 dir = normalize(uView * vec3(p.x * uLens.x, p.y * uLens.y, -1.0));
        float up = asin(clamp(dir.y, -1.0, 1.0));
        float across = atan(dir.x, -dir.z);
        float pixel = max(fwidth(up), 1e-5);

        float height = clamp(up / 0.9, 0.0, 1.0);
        vec3 col = mix(uHorizon, uSkyMid, smoothstep(0.0, 0.3, height));
        col = mix(col, uSkyTop, smoothstep(0.25, 1.0, height));
        col += uGlow * exp(-abs(up) * 16.0) * (0.45 + 0.5 * uBass);

        // Stars, twinkling with the treble, gone in the haze near the horizon.
        vec2 grid = vec2(across, up) * 110.0;
        vec2 id = floor(grid);
        float seed = hash(id);
        if (seed > 0.982) {
            vec2 spot = fract(grid) - 0.25 - 0.5 * vec2(hash(id + 3.1), hash(id + 7.7));
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + 6.0 * hash(id + 1.3)) + seed * 80.0);
            float star = 1.0 - smoothstep(0.0, 0.025 + 0.9 * pixel * 110.0, length(spot));
            col += vec3(star * twinkle * (0.35 + 0.8 * uHigh) * smoothstep(0.06, 0.35, up));
        }

        // A shooting star.
        if (uMeteor.w >= 0.0) {
            vec2 heading = vec2(cos(uMeteor.z), sin(uMeteor.z));
            vec2 head = uMeteor.xy + heading * uMeteor.w * 0.6;
            vec2 rel = vec2(across, up) - head;
            float behind = dot(rel, -heading);
            float off = abs(dot(rel, vec2(-heading.y, heading.x)));
            float trail = step(0.0, behind) * (1.0 - smoothstep(0.0, 0.16, behind)) * (1.0 - smoothstep(0.0, 0.0015 + 1.5 * pixel, off));
            trail += exp(-length(rel) * 450.0);
            col += mix(uSunTop, vec3(1.0), 0.5) * trail * sin(3.14159 * uMeteor.w) * 1.4;
        }

        // The sun: a whole disc, a corona that breathes with the bass, and hot air
        // shimmering over its crown.
        vec2 sp = vec2(across, up - uSunElevation);
        float crown = smoothstep(-0.3 * uSunRadius, 0.8 * uSunRadius, sp.y) * (1.0 - smoothstep(1.0 * uSunRadius, 1.9 * uSunRadius, length(sp)));
        sp.x += crown * (0.003 + 0.006 * uBass) * sin(up * 140.0 - uTime * 5.0) * (0.6 + 0.4 * sin(up * 37.0 + uTime * 1.7));
        float r = length(sp);
        float disc = 1.0 - smoothstep(uSunRadius - pixel, uSunRadius + pixel, r);
        vec3 face = mix(uSunBottom, uSunTop, smoothstep(-uSunRadius, 0.8 * uSunRadius, sp.y));
        face *= 0.82 + 0.04 * sin(sp.y * 70.0 + uTime * 1.1) * sin(sp.x * 23.0 - uTime * 0.7);
        float outside = max(r - uSunRadius, 0.0);
        col += uSunBottom * exp(-outside / (0.035 + 0.07 * uBass)) * (0.3 + 0.35 * uPulse) * (1.0 - disc);
        col = mix(col, face, disc);
        col += uSunTop * exp(-pow(outside / (0.004 + 0.01 * uPulse), 2.0)) * (0.25 + 0.9 * uPulse);

        // Thin rays out of the sun, like the spokes of the rising sun flag. They
        // turn with the mids: they start past the disc and fade into the sky.
        vec2 ray = vec2(across, up - uSunElevation);
        float radius = length(ray);
        float wedge = fract(atan(ray.x, ray.y) / TAU * RAY_SPOKES + uRays);
        float spoke = (1.0 - smoothstep(0.0, RAY_WIDTH, min(wedge, 1.0 - wedge)))
            * smoothstep(uSunRadius, uSunRadius * 1.06, radius)
            * exp(-max(radius - uSunRadius, 0.0) / RAY_REACH);
        col += mix(uSunBottom, vec3(1.0), 0.4) * spoke * RAY_LIFT * (0.6 + 0.25 * uMid) * (0.85 + 0.3 * uPulse);

        // Cloud banks: solid slabs of blocks, hard edged and flat shaded, drifting
        // left to right, back to front. The layer still decides where a bank sits
        // and how fast it goes; only its shape is squared off.
        for (int i = 0; i < CLOUDS; i++) {
            vec4 layer = uClouds[i];
            float depth = float(i) / float(CLOUDS - 1);
            // q is in blocks: across the bank, and in half thicknesses of it, so
            // every layer stacks the same small, wide blocks.
            vec2 q = vec2(across * layer.z - uDrift * layer.w * layer.z, (up - layer.x) / layer.y * 2.0);
            vec2 block = floor(q / vec2(CLOUD_BLOCK, 1.0));
            float row = block.y + 0.5;
            // Clusters of three columns stand a common height, with a little ragged
            // between neighbours, so banks read as lumps instead of a row of teeth.
            float cluster = floor(block.x / 3.0);
            float top = 0.5 + 0.95 * hash(vec2(cluster, 3.7 + float(i) * 9.1))
                + 0.4 * hash(vec2(block.x, 5.3 + float(i) * 2.7));
            float bottom = -0.1 - 0.6 * hash(vec2(block.x, 8.3 + float(i) * 5.7));
            float solid = step(bottom, row) * step(row, top);
            // Clusters break off the ends of the banks. The sun's face stays clear
            // of most of them, with a hard edge, and the few the hash lets through
            // drift across it.
            solid *= step(0.22, hash(vec2(cluster, 12.7 + float(i) * 4.1)));
            solid *= 1.0 - step(radius, uSunRadius * SUN_GAP)
                * step(SUN_CROSS, hash(vec2(cluster, 4.9 + float(i) * 11.3)));
            // Dark, flat and solid: the banks are silhouettes against the sky.
            vec3 shade = mix(uCloudShade, uSkyTop, 0.35 * (1.0 - depth));
            col = mix(col, shade, solid);
        }

        gl_FragColor = vec4(col, 1.0);
    }
`;

const driveFinish = {
    uniforms: {
        tDiffuse: { value: null },
        uChroma: { value: 0 },
        uScan: { value: 0.05 },
        uTime: { value: 0 },
        uResolution: { value: null },
    },
    vertexShader: finishVertex,
    fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform float uChroma, uScan, uTime;
        uniform vec2 uResolution;
        varying vec2 vUv;
        void main() {
            vec2 c = vUv - 0.5;
            vec2 split = c * (0.002 + uChroma);
            vec3 col = vec3(
                texture2D(tDiffuse, vUv + split).r,
                texture2D(tDiffuse, vUv).g,
                texture2D(tDiffuse, vUv - split).b);
            float scan = 0.5 + 0.5 * sin(vUv.y * uResolution.y * 3.14159 / 1.5);
            col *= 1.0 - uScan * scan;
            col *= 1.0 - 0.9 * dot(c * vec2(0.8, 1.0), c * vec2(0.8, 1.0));
            col += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 128.0;
            gl_FragColor = vec4(col, 1.0);
        }
    `,
};

export { terrainVertex, terrainFragment, skyVertex, skyFragment, driveFinish };
