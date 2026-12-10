/*
    FractalTunnel.js - the raymarched pipe behind the Audio Tunnel scene.

    The wall is an Apollonian style fractal wrapped around the pipe: angle,
    distance along the pipe and depth into the wall become the three axes of a
    repeating, sphere-inverting lattice. The open bore is carved out of it and a
    glowing shell closes it off behind, so the lattice is real, lit geometry with
    light coming through its holes.

    Copyright © 2021 Anthony Stellato
*/

import { TUNNEL } from '../config.js';

const float = (value) => Number(value).toFixed(6);

// The same sum of sines the scene flies the camera along (see bend() there).
const bendSum = (terms) => terms
    .map(([cycles, amplitude]) => `${float(amplitude)} * sin(z * ${float(cycles * 2 * Math.PI / TUNNEL.loop)})`)
    .join(' + ');

const tunnelVertex = /* glsl */`
    varying vec2 vNdc;
    void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const tunnelFragment = /* glsl */`
    precision highp float;

    varying vec2 vNdc;

    uniform vec2 uFit;          // NDC to ray slope
    uniform mat3 uView;
    uniform vec3 uEye;
    uniform float uTime;
    uniform sampler2D uHistory; // x: distance ahead. Row 0: bands 0-3. Row 1: bands 4, 5 and beat
    uniform float uHistoryShift;
    uniform float uEnergy;
    uniform float uTwist;
    uniform float uMorph;
    uniform float uHue;
    uniform float uZoom;
    uniform float uPetals;
    uniform float uPetalCount;
    uniform float uSides;       // lattice cells around the pipe, counted in pairs
    uniform float uLace;
    uniform float uGrid;        // lattice cells per unit along the pipe
    uniform float uStride;
    uniform vec3 uColors[4];

    const float PI = 3.14159265;
    const float RADIUS = ${float(TUNNEL.radius)};
    const float WALL = ${float(TUNNEL.wall)};
    const float FAR = ${float(TUNNEL.viewDistance)};

    vec2 bend(float z) {
        return vec2(${bendSum(TUNNEL.bendX)}, ${bendSum(TUNNEL.bendY)});
    }

    vec4 heard(float ahead, float row) {
        return texture2D(uHistory, vec2(clamp(ahead / FAR, 0.0, 1.0) + uHistoryShift, row));
    }

    // Cyclic blend through the variant's four colors.
    vec3 palette(float t) {
        t = fract(t) * 4.0;
        vec3 c = mix(uColors[0], uColors[1], smoothstep(0.0, 1.0, t));
        c = mix(c, uColors[2], smoothstep(1.0, 2.0, t));
        c = mix(c, uColors[3], smoothstep(2.0, 3.0, t));
        return mix(c, uColors[0], smoothstep(3.0, 4.0, t));
    }

    // Set by map() for shading the point it was last asked about.
    vec4 trap;
    vec3 wrapped;   // angle, distance ahead, depth into the wall

    float arch(float z) {
        float c = 0.5 + 0.5 * cos(z * 2.0 * PI / uStride);
        c *= c; c *= c;
        return c * c;
    }

    float map(vec3 p) {
        vec2 c = p.xy - bend(p.z);
        float ahead = p.z - uEye.z;
        vec4 low = heard(ahead, 0.25);
        float r = length(c);
        float angle = atan(c.y, c.x) + uTwist * ahead;

        // Sub bass swells the bore, low mids press petals into it, arches mark beats.
        float bore = RADIUS
            + 0.34 * (low.x - 0.35)
            - 0.16 * arch(p.z)
            + (0.05 + uPetals * 0.2 + 0.08 * low.z) * cos(angle * uPetalCount);
        float depth = r - bore;
        wrapped = vec3(angle, ahead, depth);

        // Bass tightens the sphere inversion, which opens and closes the lattice.
        float k = uLace + 0.16 * low.y;
        vec3 q = vec3(angle * uSides / PI, p.z * uGrid, depth * uGrid + uMorph);
        float s = 1.0;
        trap = vec4(10.0);
        for (int i = 0; i < FOLDS; i++) {
            q = -1.0 + 2.0 * fract(0.5 * q + 0.5);
            float r2 = dot(q, q);
            trap = min(trap, vec4(abs(q), r2));
            float f = k / max(r2, 0.02);
            q *= f;
            s *= f;
        }
        float lattice = 0.25 * abs(q.z) / (s * uGrid);

        // Carve the bore with a rounded edge, then close the pipe with the shell.
        float h = max(0.07 - abs(lattice + depth), 0.0) / 0.07;
        float d = max(lattice, -depth) + h * h * 0.0175;
        return min(d, WALL - depth);
    }

    // A rosette that zooms inward forever: petals in log-polar rows, every row the
    // same shape at a smaller scale, and every row lit by one of the six bands.
    vec3 rosette(vec2 p, vec4 low, vec4 high, float blur, float hue) {
        float rho = max(length(p), 0.001);
        float v = -log(rho) * 2.2 - uZoom;
        float row = floor(v);
        float u = atan(p.y, p.x) / (2.0 * PI) * 8.0 + 0.5 * mod(row, 2.0);
        float across = abs(fract(u) - 0.5) * 2.0;
        float along = fract(v);
        float soft = min(0.08 + blur / rho, 0.8);
        float tip = 0.95 * (1.0 - across * across);
        float inside = smoothstep(0.0, soft, tip - along);
        float outline = exp(-abs(tip - along) / soft * 1.4);

        float n = mod(row, 6.0);
        float level = n < 4.0 ? dot(low, vec4(equal(vec4(n), vec4(0.0, 1.0, 2.0, 3.0)))) : (n < 5.0 ? high.x : high.y);
        vec3 tone = palette(hue + n / 6.0);
        vec3 petal = tone * inside * (0.06 + 0.5 * along) + palette(hue + n / 6.0 + 0.12) * outline * 0.7;
        return petal * (0.10 + 2.2 * level * level);
    }

    vec3 normalAt(vec3 p, float e) {
        vec2 k = vec2(1.0, -1.0);
        vec3 g = k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) +
            k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e);
        // Never divide by zero: bloom would smear one bad pixel over the screen.
        return g / max(length(g), 1e-7);
    }

    void main() {
        vec3 rd = normalize(uView * vec3(vNdc * uFit, 1.0));
        vec3 ro = uEye;

        float t = 0.02;
        float d = 0.0;
        float steps = 0.0;
        for (int i = 0; i < STEPS; i++) {
            d = map(ro + rd * t);
            if (d < 0.0012 * t) break;
            t += d * 0.82;
            steps += 1.0;
            if (t > FAR) break;
        }
        t = min(t, FAR);

        vec3 p = ro + rd * t;
        float fog = 1.0 - exp(-t * t * 0.0075);
        // Light far down the pipe, so the bends read as silhouettes against it.
        vec3 distant = palette(uHue + 0.55) * (0.06 + 0.5 * uEnergy);

        map(p);
        vec4 orbit = trap;
        vec3 at = wrapped;
        vec4 low = heard(at.y, 0.25);
        vec4 high = heard(at.y, 0.75);
        float beat = high.z;

        vec3 n = normalAt(p, 0.0012 * t + 0.0006);
        float facing = clamp(dot(n, -rd), 0.0, 1.0);
        float rim = pow(1.0 - facing, 3.0);
        float occlusion = 1.0 - steps / float(STEPS);
        occlusion = 0.6 + 0.4 * occlusion;
        occlusion *= 0.25 + 0.75 * clamp(map(p + n * 0.12) / 0.12, 0.0, 1.0);

        float deep = smoothstep(0.0, WALL, at.z);
        float glassy = smoothstep(0.10, 0.30, at.z);   // the deep faces between the ribs

        // Surface hue: fractal orbit, position and mids all pull on it.
        float hue = uHue + orbit.x * 0.35 + orbit.w * 0.22 + at.y * 0.018 + deep * 0.35 + low.w * 0.25;
        vec3 base = palette(hue);

        // A lamp flying ahead of the viewer, and a softer one on the viewer.
        vec3 lampAt = vec3(bend(uEye.z + 5.0), uEye.z + 5.0);
        vec3 toLamp = lampAt - p;
        float lampD = dot(toLamp, toLamp);
        toLamp /= sqrt(lampD);
        float lamp = max(dot(n, toLamp), 0.0) * (3.0 + 6.0 * low.y) / (1.0 + lampD * 0.35);
        float head = facing * 1.5 / (1.0 + t * t * 0.25);
        vec3 col = base * (0.04 + head) + mix(base, palette(hue + 0.3), 0.5) * lamp;
        float spec = pow(max(dot(reflect(rd, n), toLamp), 0.0), 24.0);
        col += (0.35 + 0.65 * palette(hue + 0.5)) * spec * lamp * 0.8;
        // Oil-film rim.
        col += palette(hue + 0.5 + facing * 0.8) * rim * (0.12 + 0.8 * low.w);
        col *= occlusion;

        // The deep faces between the ribs are windows onto a rosette. Its middle slides
        // against the wall as it goes by, which makes it read as a hole going deeper.
        vec2 outward = normalize(p.xy - bend(p.z) + 1e-6);
        vec2 slide = vec2(dot(rd.xy, vec2(-outward.y, outward.x)), rd.z) / max(dot(rd.xy, outward), 0.45);
        vec2 pane = -1.0 + 2.0 * fract(0.5 * vec2(at.x * uSides / PI, p.z * uGrid));
        float opening = smoothstep(1.15, 0.75, length(pane)) * glassy;
        pane += slide * 0.22 * opening * opening;
        vec3 glass = rosette(pane, low, high, 0.006 + 0.004 * t, uHue + 0.2);
        glass *= 1.0 / (1.0 + t * t * 0.012);  // far off, the petals are too fine to draw
        col = mix(col, col * 0.15 + glass, opening);

        // Upper mids light fractal veins; treble scatters glints along them.
        float vein = exp(-orbit.y * 26.0);
        col += palette(hue + 0.4) * vein * (0.08 + 2.2 * high.x * high.x) * (1.0 - glassy);
        float cell = fract(sin(dot(floor(vec2(at.x * uSides * 3.0, p.z * 9.0)), vec2(127.1, 311.7))) * 43758.5453);
        float twinkle = smoothstep(0.75, 1.0, sin(cell * 40.0 + uTime * 7.0) * 0.5 + 0.5);
        col += (0.5 + 0.5 * palette(hue)) * exp(-orbit.w * 18.0) * twinkle * 7.0 * high.y * high.y;

        // A beat is a hoop of light racing away down the pipe.
        col += (0.1 + palette(uHue + 0.1)) * beat * beat * 0.7 * (0.12 + 1.0 * rim + 0.8 * vein) * occlusion;
        col += base * arch(p.z) * (0.03 + 0.3 * low.y) * occlusion;

        col = mix(col, distant, fog);
        gl_FragColor = vec4(min(col, vec3(12.0)), 1.0);
    }
`;

// Lens and film: edge dispersion, filmic curve, vignette and dither.
const tunnelFinish = {
    uniforms: { tDiffuse: { value: null }, uKick: { value: 0 } },
    vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform float uKick;
        void main() {
            vec2 c = vUv - 0.5;
            float edge = dot(c, c);
            vec2 split = c * edge * (0.012 + 0.03 * uKick);
            vec3 col = vec3(
                texture2D(tDiffuse, vUv + split).r,
                texture2D(tDiffuse, vUv).g,
                texture2D(tDiffuse, vUv - split).b);
            col *= 1.0 - 0.75 * edge;
            col = max(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.25), 0.0) * 0.85;
            col = clamp(col * (2.51 * col + 0.03) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
            col = pow(col, vec3(1.0 / 2.2));
            col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
            gl_FragColor = vec4(col, 1.0);
        }
    `,
};

export { tunnelVertex, tunnelFragment, tunnelFinish };
