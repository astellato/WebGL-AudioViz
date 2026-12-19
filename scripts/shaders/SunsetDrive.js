/*
    SunsetDrive.js - shaders for the Sunset Drive scene.

    The terrain is a dense lattice of triangles whose vertices are lifted by
    noise, by the spectrum history and by beat shockwaves; the fragment shader
    draws the triangle edges itself, so the mesh needs no wireframe pass. The
    valley floor wanders with the ground, which is the path the camera steers
    down. The sky is one full screen quad: gradient, stars, a shooting star, a
    whole sun with its corona, its turning rays and heat shimmer. Instanced
    neon-edged boxes drift in front of and behind it. The finish pass adds the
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
    #define RISE ${float(drive.rise)}
    #define PEAK ${float(drive.peak)}
    #define HALF_WIDTH ${float(drive.halfWidth)}
    #define SPECTRUM_HEIGHT ${float(drive.spectrumHeight)}
    #define SPECTRUM_SPAN ${float(drive.spectrumSpan)}
    #define WAVE_LIFT ${float(drive.waveLift)}
    uniform sampler2D uHistory, uRoad;
    uniform float uScroll, uShift, uCell, uSwell;
    uniform vec4 uWaveZ, uWaveAmp;

    varying vec3 vWorld;
    varying vec2 vLattice;
    varying float vSpectrum, vWave, vSlope, vShoulder;

    ${noise}

    void main() {
        // The mesh only ever moves by a fraction of two rows, so every vertex sits on
        // a lattice point of the ground and the facets never swim.
        float z = position.z + uShift;
        float ground = z - uScroll;
        float row = floor(-ground / uCell + 0.5);
        vec2 lattice = vec2(floor(position.x / uCell + 0.5), mod(row, WRAP));

        // Distance to the nearer branch. At zero separation this is one valley.
        vec4 road = texture2D(uRoad, vec2(0.5, (lattice.y + 0.5) / WRAP));
        float x = position.x - road.x;
        float side = abs(abs(x) - road.y);
        float slope = smoothstep(road.z, road.z + RISE, side);
        float grow = 0.45 + 0.55 * smoothstep(road.z, HALF_WIDTH * 0.5, side);
        float jag = hash(lattice + 0.5);
        float hills = 0.65 * vnoise(lattice * 0.125, WRAP * 0.125) + 0.35 * vnoise(lattice * 0.25 + 7.0, WRAP * 0.25);
        // Bass shapes foothills, mids raise ridges, treble cuts sharp summits.
        // Offset the two ranges so they don't mirror the same spectrum.
        float column = clamp((side - road.z) / SPECTRUM_SPAN, 0.0, 1.0);
        if (x < 0.0) column = 1.0 - column;
        float y = (mod(row, ROWS) + 0.5) / ROWS;
        float stride = COLUMNS + 3.0;
        float level = texture2D(uHistory, vec2((column * (COLUMNS - 1.0) + 0.5) / stride, y)).r;
        vec3 bands = vec3(
            texture2D(uHistory, vec2((COLUMNS + 0.5) / stride, y)).r,
            texture2D(uHistory, vec2((COLUMNS + 1.5) / stride, y)).r,
            texture2D(uHistory, vec2((COLUMNS + 2.5) / stride, y)).r);
        bands = (bands * 255.0 - 128.0) / 127.0;
        float ridge = mix(bands.x, bands.y, smoothstep(4.0, 24.0, side)) * hills;
        float summit = bands.z * jag * jag * grow;
        float relief = 0.65 * ridge + 0.4 * summit + 0.35 * level * level * hills;
        float height = PEAK * grow * (0.18 + 0.7 * hills + 0.2 * jag);
        height = slope * max(0.25 * height, height + SPECTRUM_HEIGHT * relief) * (1.0 + 0.045 * uSwell);
        // Open a clearing around the old line and let a spire break through
        // just before the camera swerves. Its centre stays fixed in the world.
        float oldLine = abs(x + road.w * ${float(drive.slalom.dodge)});
        float clearing = smoothstep(0.0, 0.7, abs(road.w)) * (1.0 - smoothstep(4.0, 9.0, oldLine));
        float rock = max(0.0, 1.0 - oldLine / ${float(drive.slalom.rockRadius)} - (1.0 - abs(road.w)) * 12.0);
        float emerge = 1.0 - smoothstep(${drive.slalom.rockApproach.map(float).join(', ')}, -z);
        height = height * (1.0 - clearing) + ${float(drive.slalom.rockHeight)} * rock * emerge;

        float wave = 0.0;
        for (int i = 0; i < 4; i++) {
            float dz = z - uWaveZ[i];
            wave += uWaveAmp[i] * exp(-dz * dz * 0.06);
        }
        height += WAVE_LIFT * wave * (0.3 + slope);

        vWorld = vec3(position.x, height, z);
        vLattice = vec2(position.x / uCell, -ground / uCell);
        vSpectrum = level;
        vWave = wave + rock * emerge;
        vSlope = slope;
        vShoulder = side - road.z;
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
    varying float vSpectrum, vWave, vSlope, vShoulder;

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
        float core = 1.0 - smoothstep(0.3, 1.0 + 0.16 * uPulse, edge);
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
        col += lineColor * line * (0.85 + 0.25 * uMid + 0.55 * vWave);
        // A thin continuous shoulder makes the split legible against the grid.
        float aa = max(fwidth(vShoulder), 0.001);
        float trim = 1.0 - smoothstep(0.025, 0.065 + aa, abs(vShoulder));
        col = mix(col, uHot * 1.6, trim);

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

// Hide the distant banks at the exact edge of the disc, including its shimmer.
const sunShape = /* glsl */`
    vec2 sunOffset(float across, float up) {
        vec2 sp = vec2(across, up - uSunElevation);
        float crown = smoothstep(-0.3 * uSunRadius, 0.8 * uSunRadius, sp.y) * (1.0 - smoothstep(1.0 * uSunRadius, 1.9 * uSunRadius, length(sp)));
        sp.x += crown * (0.003 + 0.006 * uBass) * sin(up * 140.0 - uTime * 5.0) * (0.6 + 0.4 * sin(up * 37.0 + uTime * 1.7));
        return sp;
    }

    float sunDisc(float r, float pixel) {
        return 1.0 - smoothstep(uSunRadius - pixel, uSunRadius + pixel, r);
    }
`;

const skyFragment = /* glsl */`
    #define TAU 6.2831853
    #define RAY_SPOKES ${float(drive.rays.spokes)}
    #define RAY_WIDTH ${float(drive.rays.width)}
    #define RAY_REACH ${float(drive.rays.reach)}
    #define RAY_LIFT ${float(drive.rays.lift)}

    uniform mat3 uView;
    uniform vec2 uLens;
    uniform float uRays;
    uniform vec4 uMeteor;   // start across, start up, heading, progress (negative: none)
    ${colorUniforms}

    varying vec2 vUv;

    ${noise}
    ${sunShape}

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
        vec2 sp = sunOffset(across, up);
        float r = length(sp);
        float disc = sunDisc(r, pixel);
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

        gl_FragColor = vec4(col, 1.0);
    }
`;

const cloudVertex = /* glsl */`
    #define RANGE ${float(drive.cloudRange)}
    uniform vec4 uClouds[${drive.clouds.length}];
    uniform vec4 uCloudMotion[${drive.clouds.length * drive.cloudBanks}]; // birth, speed, scale, lifetime
    uniform vec3 uEye;
    attribute vec4 bank; // centre x and z, layer, spawn slot
    attribute vec4 cell; // column, row, horizontal repeat, assembly delay
    varying vec2 vUv;
    varying vec3 vDir, vFace;
    varying float vFront, vBehind, vClosed;
    varying vec4 vStroke;
    ${colorUniforms}

    void main() {
        vec4 layer = uClouds[int(bank.z)];
        vec4 motion = uCloudMotion[int(bank.w)];
        float age = uTime - motion.x;
        // Run the same construction backwards at the end of the bank's life.
        float progress = (min(age, motion.w - age) - cell.w) / ${float(drive.cloudEdgeSeconds)};
        if (motion.z == 0.0 || progress <= 0.0) {
            gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
            return;
        }
        // All banks run parallel to world X and drift along that axis alone.
        float x = mod(bank.x + motion.x * layer.w + age * motion.y, 2.0 * RANGE) - cell.z * 2.0 * RANGE;
        vec3 p = (position + vec3(cell.xy, 0.0)) * vec3(layer.z, layer.y, layer.z * ${float(drive.cloudDepth)});
        p = p * motion.z + vec3(x, layer.x, bank.y);
        vDir = p - uEye;
        // Each component is the tracing tip minus the distance along that
        // edge (bottom, right, top, left). Shared edges use the same clock
        // on both faces. Trace the front, then the underside, then the side.
        // Start branches at a corner that's already attached to the middle row.
        vec4 start = vec4(0.0, 1.0, 2.0, 3.0);
        if (cell.y < 0.0) start = start.yzwx;
        if (cell.y > 1.0) start = start.wxyz;
        float depth = 0.5 - position.z;
        if (abs(normal.z) > 0.5) {
            vUv = position.xy + 0.5;
            vStroke = progress - start - vec4(vUv, 1.0 - vUv);
            vClosed = progress - 4.0;
        } else if (abs(normal.y) > 0.5) {
            vUv = vec2(position.x + 0.5, depth);
            vStroke = progress - vec4(start.x, 4.0, 5.0, 6.0) - vec4(vUv, 1.0 - vUv);
            vClosed = progress - 7.0;
        } else {
            float up = position.y + 0.5;
            vUv = vec2(up, depth);
            float front = normal.x > 0.0 ? start.y + up : start.w + (1.0 - up);
            float bottom = normal.x > 0.0 ? 4.0 + depth : 6.0 + (1.0 - depth);
            vStroke = progress - vec4(front, 8.0 + (1.0 - depth), 7.0 + up, bottom);
            vClosed = progress - 9.0;
        }
        vFront = position.z + 0.5;
        vBehind = float(bank.z < ${float(drive.cloudsBehindSun)});
        // Dark undersides, coloured sides and a brighter upper edge.
        float light = 0.16 + 0.28 * abs(normal.z) + 0.16 * normal.y;
        vFace = mix(uCloudShade, uLine, light) + uHot * (position.y + 0.5) * 0.2;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }
`;

const cloudFragment = /* glsl */`
    ${colorUniforms}
    ${sunShape}
    varying vec2 vUv;
    varying vec3 vDir, vFace;
    varying float vFront, vBehind, vClosed;
    varying vec4 vStroke;

    void main() {
        vec2 pixel = max(fwidth(vUv), vec2(1e-5));
        vec4 edge = vec4(vUv.y, 1.0 - vUv.x, 1.0 - vUv.y, vUv.x) / pixel.yxyx;
        vec3 dir = normalize(vDir);
        float up = asin(clamp(dir.y, -1.0, 1.0));
        vec2 sp = sunOffset(atan(dir.x, -dir.z), up);
        float r = length(sp);
        float disc = sunDisc(r, max(fwidth(up), 1e-5));
        if (vBehind > 0.5 && r < uSunRadius) discard;
        // Leave the sky visible inside an open loop. Only completed faces fill.
        if (vClosed < 0.0) edge += 2.0 * (1.0 - step(vec4(0.0), vStroke));
        float distanceToEdge = min(min(edge.x, edge.y), min(edge.z, edge.w));
        if (vClosed < 0.0 && distanceToEdge > 1.3) discard;
        float wire = 1.0 - smoothstep(0.25, 1.3, distanceToEdge);
        vec3 neon = mix(uLine, uHot, 0.12 + 0.68 * vFront) * (0.95 + 0.4 * vFront);
        vec3 outline = mix(neon, mix(uCloudShade, uLine, 0.5), disc);
        gl_FragColor = vec4(mix(vFace, outline, wire), 1.0);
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

export { terrainVertex, terrainFragment, skyVertex, skyFragment, cloudVertex, cloudFragment, driveFinish };
