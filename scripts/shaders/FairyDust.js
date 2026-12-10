/*
    FairyDust.js - grains of light: the woven mesh, the fairies' trails, the night sky.

    Nothing is simulated. Every grain works out where it is from its seed and the
    clock, so hundreds of thousands cost one draw call and no CPU. The mesh gets its
    silk from density: grains are dim and additive, and where a fold turns edge on
    they pile up into a bright line.

    Copyright © 2021 Anthony Stellato
*/

import { FAIRY_DUST } from '../config.js';

const float = (value) => Number(value).toFixed(6);

const common = /* glsl */`
    #define TAU 6.2831853
    #define FAIRIES ${FAIRY_DUST.fairies.length}

    uniform float uTime;
    uniform float uPixels;       // physical pixels per unit of slope
    uniform float uFocus;        // distance from the eye that is sharp
    uniform vec3 uBands;         // bass, mids, treble
    uniform float uEnergy;
    uniform float uBeat;         // a beat as light: instant
    uniform float uSwell;        // a beat as motion: eased
    uniform vec3 uColors[4];
    uniform sampler2D uHistory;  // x: age. Row 0: bands 0-3. Row 1: bands 4, 5 and beat
    uniform float uHistoryShift;

    attribute vec4 seed;

    varying vec3 vColor;
    varying float vStar;
    varying float vBokeh;

    vec3 palette(float x) {
        x = fract(x) * 4.0;
        float k = smoothstep(0.0, 1.0, fract(x));
        return x < 1.0 ? mix(uColors[0], uColors[1], k)
             : x < 2.0 ? mix(uColors[1], uColors[2], k)
             : x < 3.0 ? mix(uColors[2], uColors[3], k)
             : mix(uColors[3], uColors[0], k);
    }

    vec4 heard(float age, float row) {
        return texture2D(uHistory, vec2(age * ${float(FAIRY_DUST.historyRate / FAIRY_DUST.historySamples)} + uHistoryShift, row));
    }

    float twinkle(float rate) {
        return pow(0.5 + 0.5 * sin(uTime * rate * (2.0 + 4.0 * seed.y) + TAU * seed.z), 14.0);
    }

    // Places a grain. size is in world units; a grain out of focus spreads its light.
    void emit(vec3 p, float size, float spread, float maxPixels, vec3 light) {
        vec4 eye = modelViewMatrix * vec4(p, 1.0);
        float depth = max(-eye.z, 0.05);
        gl_Position = projectionMatrix * eye;
        float sharp = max(size * uPixels / depth, 1.4);
        float blur = abs(depth - uFocus) / depth * spread * uPixels;
        float drawn = min(sharp + blur, maxPixels);
        gl_PointSize = drawn;
        vBokeh = smoothstep(1.0, 4.0, drawn / sharp);
        // Grains about to touch the lens fade out rather than fill the screen.
        vColor = light * (sharp * sharp) / (drawn * drawn) * smoothstep(0.3, 1.4, depth);
        // Slivers too small to rasterize evenly are dimmed instead.
        vColor *= min(1.0, pow(size * uPixels / depth / 1.4, 2.0));
    }
`;

const meshVertex = /* glsl */`
    ${common}

    uniform float uGain;         // evens out brightness across resolutions and grain counts
    uniform int uFigure;
    uniform int uFigureBefore;
    // x: this figure's. y: the previous one's.
    uniform vec2 uUnrest;
    uniform vec2 uExposure;
    uniform vec2 uThreads[2];
    uniform float uMorph;
    uniform float uFlap;
    uniform float uSpin;
    uniform vec3 uFairies[FAIRIES];

    // Folds space over itself at smaller and smaller scales.
    vec3 fold(vec3 p, float amount) {
        float f = 0.9;
        for (int i = 0; i < 5; i++) {
            p += amount * 0.5 * sin(f * p.yzx + uTime * 0.33 + vec3(0.0, 2.1, 4.2) + f) / f;
            p.xz = mat2(0.857, 0.515, -0.515, 0.857) * p.xz;
            f *= 1.72;
        }
        // Undo the turns so the figure keeps its bearings.
        p.xz = mat2(-0.906, -0.423, 0.423, -0.906) * p.xz;
        return p;
    }

    vec3 silk(vec2 g) {
        float x = (g.x - 0.5) * 10.0;
        float z = (g.y - 0.5) * 3.4;
        float bass = heard(abs(x) * 0.16, 0.25).x;
        float y = (0.35 + 0.75 * bass) * sin(x * 0.85 - uTime * 0.6 + 0.6 * z)
                + 0.3 * sin(z * 1.7 + x * 0.4 + uTime * 0.45);
        float roll = 0.6 * sin(x * 0.45 + uTime * 0.21);
        return vec3(x, y + z * sin(roll), z * cos(roll));
    }

    // Three rings of eight petals, upright at the heart and lying open at the rim.
    vec3 lotus(vec2 g) {
        float ring = floor(g.x * 3.0);
        float petal = fract(g.x * 3.0) * 8.0;
        float outward = ring / 2.0;
        float across = fract(petal) * 2.0 - 1.0;
        float a = (floor(petal) + 0.5 * mod(ring, 2.0)) / 8.0 * TAU + uSpin;
        float size = mix(1.45, 2.7, outward);
        // Bass opens the flower.
        float rise = mix(1.15, 0.1, outward) - 0.22 * uBands.x * (1.0 - outward) + 0.06 * sin(uTime + ring);
        float along = size * g.y;
        float side = across * size * 0.21 * sin(3.1416 * pow(g.y, 1.25));
        float tip = rise + 0.35 * g.y * g.y;
        float r = 0.12 + along * cos(tip);
        float y = along * sin(tip) + 0.5 * side * side - 0.75;
        vec3 p = vec3(r * cos(a) - side * sin(a), y, r * sin(a) + side * cos(a));
        // Tip the open face toward the viewer.
        p.yz = mat2(0.94, 0.34, -0.34, 0.94) * p.yz;
        return p;
    }

    vec3 galaxy(vec2 g) {
        float r = 0.1 + 2.9 * pow(g.x, 0.75);
        float arm = floor(g.y * 2.0);
        float across = fract(g.y * 2.0) * 2.0 - 1.0;
        float a = arm * TAU / 2.0 - 2.3 * log(r + 0.2) + across * across * across * 0.95 - uSpin * 2.0;
        float puff = (seed.w - 0.5) * exp(-r * 0.9) * 1.5;
        float y = puff + 0.12 * sin(a * 2.0 + r * 3.0 - uTime) + 0.3 * across * across * across * exp(-r * 0.6);
        vec3 p = vec3(r * cos(a), y, r * sin(a));
        p.yz = mat2(0.82, 0.57, -0.57, 0.82) * p.yz;
        return p;
    }

    // A ribbon tied in a trefoil.
    vec3 ring(vec2 g) {
        float b = g.x * TAU;
        vec3 hub = vec3(cos(2.0 * b), sin(2.0 * b), 0.0);
        vec3 out_ = hub * cos(3.0 * b) + vec3(0.0, 0.0, sin(3.0 * b));
        vec3 up = -hub * sin(3.0 * b) + vec3(0.0, 0.0, cos(3.0 * b));
        float twist = 4.0 * b + uTime * 0.5;
        float wide = (g.y - 0.5) * (0.75 + 0.7 * uBands.x);
        vec3 p = hub * 1.65 + out_ * 0.72 + wide * (out_ * cos(twist) + up * sin(twist));
        p.xy = mat2(cos(uSpin), sin(uSpin), -sin(uSpin), cos(uSpin)) * p.xy;
        return p;
    }

    vec3 butterfly(vec2 g) {
        float side = g.x < 0.5 ? -1.0 : 1.0;
        float bob = 0.15 * sin(uFlap - 1.2);
        if (g.y < 0.035) {
            float s = fract(g.y / 0.035 * 7.0);
            // Feelers, then the body.
            if (g.y < 0.004) return vec3(side * (0.05 + 0.6 * s * s), 0.75 + 1.1 * s - 0.25 * s * s + bob, 0.35 * s);
            vec2 round = vec2(cos(g.x * TAU), sin(g.x * TAU)) * 0.1 * sqrt(sin(s * 3.1) + 0.01);
            return vec3(round.x, -1.0 + 1.8 * s + bob, round.y);
        }
        // A fore and a hind wing, each a lobe of the angle up from straight down.
        float a = (abs(g.x - 0.5) * 2.0 - 0.5) * TAU * 0.5;
        float fore = 2.95 * pow(max(cos(1.75 * (a - 0.62)), 0.0), 0.5);
        float hind = 2.15 * pow(max(cos(1.75 * (a + 0.68)), 0.0), 0.5);
        float r = max(fore, hind) * (1.0 + 0.035 * cos(a * 30.0) * pow(g.y, 6.0));
        r *= 0.03 + 0.97 * pow((g.y - 0.035) / 0.965, 0.6);
        float x = r * cos(a);
        // A flutter runs out to the wing tips late.
        float lift = 0.3 + 0.55 * sin(uFlap - x * 0.3);
        return vec3(side * x * cos(lift), r * sin(a) + bob, x * sin(lift) - 0.2);
    }

    vec3 figure(int which, vec2 g, float unrest) {
        vec3 p = which == 0 ? silk(g) : which == 1 ? lotus(g) : which == 2 ? galaxy(g)
               : which == 3 ? ring(g) : butterfly(g);
        return fold(p, unrest * (0.75 + 0.5 * uBands.y));
    }

    // Grains crowd together at a figure's heart, so each one there shines less.
    float crowding(int which, vec2 g) {
        return which == 1 ? 0.15 + 0.5 * g.y + 2.4 * smoothstep(0.8, 1.0, abs(fract(g.x * 24.0) * 2.0 - 1.0)) : which == 2 ? 0.5 + 0.5 * g.x
             : which == 4 ? g.y < 0.035 ? 0.7 : 0.15 + 0.8 * g.y * g.y + smoothstep(0.92, 1.0, g.y) : 1.0;
    }

    vec2 weave(vec2 g, vec2 threads) {
        if (seed.x < 0.42) g.y = (floor(g.y * threads.y) + 0.5) / threads.y;
        else if (seed.x < 0.66) g.x = (floor(g.x * threads.x) + 0.5) / threads.x;
        return g;
    }

    void main() {
        // A few grains never join the mesh: they hang in the air all around it.
        if (seed.x > 0.992) {
            vec3 home = vec3(position.xy * 2.0 - 1.0, seed.w * 2.0 - 1.0);
            vec3 p = home * vec3(7.0, 4.0, 5.0);
            p += 0.5 * sin(p.yzx * 0.8 + uTime * (0.1 + 0.2 * seed.y) + TAU * seed.z);
            float spark = twinkle(0.5);
            vStar = 0.0;
            emit(p, 0.012 + 0.018 * seed.y * seed.y, 0.012, 64.0,
                palette(seed.z) * (0.25 + 1.6 * spark * (0.3 + uBands.z)));
            return;
        }

        // Most grains sit on the threads of the weave, the rest between them.
        vec2 g = weave(position.xy, uThreads[0]);
        vec2 before = weave(position.xy, uThreads[1]);

        // A new figure forms grain by grain, through a cloud of loose dust.
        float m = smoothstep(0.0, 1.0, uMorph * 1.7 - 0.7 * seed.y);
        vec3 p = m < 1.0 ? figure(uFigureBefore, before, uUnrest.y) : vec3(0.0);
        if (m > 0.0) p = mix(p, figure(uFigure, g, uUnrest.x), m);
        vec3 astray = normalize(seed.yzw * 2.0 - 1.0 + 0.001);
        p += (astray + 0.6 * sin(p.yzx * 2.0 + uTime)) * sin(m * TAU * 0.5) * 0.9 * seed.w;

        // What was heard spreads out from the middle.
        float reach = length(p) * 0.2;
        vec4 low = heard(reach, 0.25);
        vec4 high = heard(reach, 0.75);
        p *= 1.0 + 0.10 * low.x + 0.06 * high.z + 0.05 * uSwell;

        // Beats shake dust off the weave.
        float loose = pow(seed.w, 9.0);
        p += astray * loose * (0.12 + 1.1 * high.z + 0.3 * low.z);
        p += 0.008 * sin(p.zxy * 16.0 + uTime * 1.5) * low.w;

        // Passing fairies stir the weave and light it.
        float lit = 0.0;
        for (int i = 0; i < FAIRIES; i++) {
            vec3 away = p - uFairies[i];
            float near = exp(-dot(away, away) * 2.2);
            lit += near;
            p += away * near * (0.25 + 0.6 * uSwell);
        }

        float hue = 0.5 * abs(g.x - 0.5) + 0.26 * g.y + 0.10 * length(p) - uTime * 0.018;
        vec3 color = mix(palette(hue), palette(hue + 0.3), 0.5 + 0.5 * sin(p.y * 2.2 + p.x + uTime * 0.2));

        float glow = 0.3 + 0.35 * uEnergy + 0.3 * low.y + 0.35 * uBeat;
        vec3 light = color * glow;
        light += palette(hue + 0.15) * high.z * 0.9;
        light += mix(color, vec3(1.0, 0.86, 0.66), 0.4) * lit * (0.7 + 1.0 * uBeat);
        light *= 0.4 + 1.2 * seed.z * seed.z;
        light *= mix(uExposure.y * crowding(uFigureBefore, before), uExposure.x * crowding(uFigure, g), m);

        // One grain in a thousand catches the light.
        float spark = step(0.999, seed.y) * twinkle(1.0) * (0.2 + 0.6 * high.x + 0.5 * high.z);
        vStar = min(1.0, spark * 3.0);
        light = mix(light * uGain, mix(color, vec3(1.0, 0.95, 0.85), 0.7) * spark * 2.0, vStar);
        emit(p, mix(0.0085 * (0.7 + 0.6 * seed.z), 0.08 + 0.16 * spark, vStar), 0.0025, 48.0, light);
    }
`;

const trailVertex = /* glsl */`
    ${common}

    uniform float uClock;
    uniform vec4 uFlights[FAIRIES];

    // The same path the scene places its fairies on (see flight() there).
    vec3 flight(vec4 f, float clock) {
        float s = clock * ${float(2 * Math.PI / FAIRY_DUST.loop)};
        return vec3(${FAIRY_DUST.reach.map(float).join(', ')})
            * sin(vec3(f.x * s + f.w, f.y * s + f.w * 1.7, f.z * s + f.w * 2.3))
            + 0.22 * sin(s * vec3(97.0, 113.0, 89.0) + f.w);
    }

    void main() {
        vec4 f = uFlights[int(position.y + 0.5)];
        vec3 color = palette(0.45 + position.y * 0.23 + 0.12 * seed.z);

        if (position.z > 0.5) {
            // The fairy herself.
            vStar = 1.0;
            emit(flight(f, uClock), 0.42 + 0.2 * uBeat, 0.0, 220.0,
                mix(color, vec3(1.0, 0.93, 0.82), 0.45) * (1.2 + 0.8 * uEnergy + 1.6 * uBeat));
            return;
        }

        const float LIFE = ${float(FAIRY_DUST.life)};
        float lived = fract(position.x + uClock / LIFE);
        // Uneven lives, so the trail thins out instead of ending.
        float age = lived * LIFE;
        float left = 1.0 - lived / (0.3 + 0.7 * seed.w);
        vec4 low = heard(age, 0.25);
        vec4 high = heard(age, 0.75);

        vec3 p = flight(f, uClock - age);
        vec3 astray = seed.yzw * 2.0 - 1.0;
        // A beat throws the dust wider as it is shed.
        p += astray * (0.03 + (0.10 + 0.22 * high.z) * (1.0 - exp(-age * 1.6)) + 0.04 * age);
        p += 0.05 * age * sin(p.yzx * 2.7 + age + uTime * 0.2);
        p.y -= 0.028 * age * age;

        float spark = twinkle(1.5);
        float shed = 0.25 + 0.8 * low.w + 0.8 * high.x + 2.0 * high.z;
        float big = step(0.95, seed.y);
        vec3 light = mix(color, vec3(1.0, 0.9, 0.7), 0.5 * exp(-age * 1.5) + 0.3 * spark);
        light *= shed * (0.10 + 0.9 * spark) * max(left, 0.0) * (0.6 + 0.8 * exp(-age));
        vStar = big * spark;
        emit(p, 0.014 + 0.016 * seed.z + 0.13 * vStar, 0.005, 48.0, light * step(0.0, left));
    }
`;

const dustFragment = /* glsl */`
    varying vec3 vColor;
    varying float vStar;
    varying float vBokeh;

    void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r = length(c);
        if (r > 1.0) discard;
        float soft = (1.0 - r * r) * (1.0 - r * r);
        // Out of focus, a point of light becomes a disc with a brighter rim.
        float disc = smoothstep(1.0, 0.85, r) * (0.45 + 0.4 * r * r);
        float light = mix(soft, disc, vBokeh);
        if (vStar > 0.01) {
            vec2 a = abs(c);
            vec2 d = abs(vec2(c.x + c.y, c.x - c.y)) * 0.7071;
            float rays = exp(-a.x * 46.0 - a.y * 4.5) + exp(-a.y * 46.0 - a.x * 4.5)
                       + 0.35 * (exp(-d.x * 40.0 - d.y * 7.0) + exp(-d.y * 40.0 - d.x * 7.0));
            float star = (rays + 1.4 * exp(-r * r * 110.0) + 0.06 * exp(-r * 4.0)) * (1.0 - r);
            light = mix(light, star, vStar);
        }
        gl_FragColor = vec4(vColor * light, 1.0);
    }
`;

const skyVertex = /* glsl */`
    varying vec2 vNdc;
    void main() {
        vNdc = position.xy;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

// A dim nebula, so the dust hangs in a place and not in a void.
const skyFragment = /* glsl */`
    varying vec2 vNdc;
    uniform vec2 uFit;
    uniform float uTime;
    uniform float uEnergy;
    uniform float uBeat;
    uniform vec3 uBands;
    uniform vec3 uColors[4];
    void main() {
        vec2 q = vNdc * uFit;
        vec2 p = q * 1.5 + vec2(uTime * 0.02, 0.0);
        float f = 1.0;
        for (int i = 0; i < 6; i++) {
            p += 0.7 * sin(f * p.yx + uTime * 0.09 + vec2(0.0, 1.7) + f) / f;
            p = mat2(0.8, 0.6, -0.6, 0.8) * p;
            f *= 1.5;
        }
        float veil = 0.5 + 0.5 * sin(p.x * 1.3 + p.y);
        float wisp = pow(0.5 + 0.5 * sin(p.y * 2.1 - p.x * 0.7), 3.0);
        vec3 col = mix(uColors[0], uColors[1], veil) * 0.016 * veil;
        col += mix(uColors[2], uColors[1], veil) * wisp * (0.006 + 0.016 * uBands.x);
        col *= exp(-dot(q, q) * 0.35);
        col += mix(uColors[0], uColors[2], veil) * exp(-dot(q, q) * 2.2) * (0.01 + 0.03 * uEnergy + 0.03 * uBeat);
        gl_FragColor = vec4(col + vec3(0.0012, 0.0014, 0.004), 1.0);
    }
`;

// Film: a touch of dispersion, a shoulder that keeps bright dust colored, vignette and dither.
const dustFinish = {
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
            vec2 split = c * edge * (0.003 + 0.012 * uKick);
            vec3 col = vec3(
                texture2D(tDiffuse, vUv + split).r,
                texture2D(tDiffuse, vUv).g,
                texture2D(tDiffuse, vUv - split).b);
            col *= 1.0 - 0.8 * edge;
            col = max(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.25), 0.0);
            float peak = max(max(col.r, col.g), max(col.b, 1e-4));
            vec3 hued = col * (1.0 - exp(-1.25 * peak)) / peak;
            col = mix(hued, 1.0 - exp(-1.25 * col), 0.35);
            col = pow(col, vec3(1.0 / 2.2));
            col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
            gl_FragColor = vec4(col, 1.0);
        }
    `,
};

export { meshVertex, trailVertex, dustFragment, skyVertex, skyFragment, dustFinish };
