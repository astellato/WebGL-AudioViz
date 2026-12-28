/*
    BlobShader.js - the blob, and the glow and stars behind it.

    The surface is a sphere whose radius varies with direction, and the radius is
    an exponential, so it is always above zero: however loud the music gets, the
    blob swells and dents but never folds through itself. Its height is a sum of
    travelling sine waves in a gently bent space, which has an exact slope: the
    same few sines that move a vertex also give its normal, and so the lighting.

    Copyright © 2021 Anthony Stellato
*/

export const blobVertex = /* glsl */`
    uniform float radius;
    uniform float bend;
    uniform vec3 bendPhase;
    uniform vec4 waves[WAVES];      // xyz: direction times frequency, w: phase
    uniform float heights[WAVES];
    uniform vec4 ripples[RIPPLES];  // xyz: where it starts, w: how far it has travelled
    uniform float ripplePower[RIPPLES];

    varying vec3 vNormal;
    varying vec3 vEye;
    varying float vHeight;

    void main() {
        vec3 n = position;
        vec3 p = n + bend * sin(2. * n.yzx + bendPhase);

        float height = 0.;
        vec3 slope = vec3(0.);
        for (int i = 0; i < WAVES; i++) {
            float angle = dot(waves[i].xyz, p) + waves[i].w;
            height += heights[i] * sin(angle);
            slope += heights[i] * cos(angle) * waves[i].xyz;
        }
        // Back through the bend, by the chain rule.
        slope += 2. * bend * cos(2. * n + bendPhase.zxy) * slope.zxy;

        // A beat sends a ring from one side of the blob to the other.
        for (int i = 0; i < RIPPLES; i++) {
            float x = (dot(ripples[i].xyz, n) - 1. + ripples[i].w) / RIPPLE_WIDTH;
            float ring = ripplePower[i] * exp(-x * x);
            height += ring;
            slope -= ring * 2. * x / RIPPLE_WIDTH * ripples[i].xyz;
        }

        vec4 eye = modelViewMatrix * vec4(n * radius * exp(height), 1.);
        // Lean away from the climb: only the slope along the sphere counts.
        vNormal = normalMatrix * (n - slope + n * dot(n, slope));
        vEye = -eye.xyz;
        vHeight = height;
        gl_Position = projectionMatrix * eye;
    }
`;

export const blobFragment = /* glsl */`
    uniform vec3 low, mid, high, rim;
    uniform float shift, glow;
    uniform int surface;

    varying vec3 vNormal;
    varying vec3 vEye;
    varying float vHeight;

    vec3 ramp(float t) {
        t = clamp(t, 0., 1.) * 2.;
        return mix(mix(low, mid, smoothstep(0., 1., t)), high, smoothstep(1., 2., t));
    }

    void main() {
        vec3 n = normalize(vNormal), v = normalize(vEye);
        vec3 key = normalize(vec3(-.45, .75, .6));
        float away = 1. - clamp(dot(n, v), 0., 1.);
        float soft = .5 + .5 * dot(n, key);
        float gloss = pow(max(dot(n, normalize(key + v)), 0.), 60.);
        // Colour follows height, and leans top to bottom so no moment is one flat colour.
        float tone = .42 + shift + .6 * vHeight + .28 * n.y;

        vec3 color;
        if (surface == PEARL) {
            // A pale body with a film whose colour turns with the viewing angle.
            vec3 film = .5 + .5 * cos(6.2832 * (.9 * away + vHeight + shift + vec3(0., .33, .67)));
            color = mix(mid, film, .25 + .6 * away) * (.06 + .95 * soft * soft)
                + rim * pow(away, 4.) * (.2 + .6 * glow) + .45 * gloss;
        } else if (surface == GLASS) {
            // A dark body lit along its edges.
            color = ramp(tone) * (.02 + .1 * soft + 1.1 * pow(away, 1.8) * (.6 + glow))
                + rim * pow(away, 5.) * .7 + .6 * gloss * gloss * gloss;
        } else {
            color = ramp(tone) * (.08 + 1.05 * soft * soft)
                + rim * pow(away, 3.) * (.3 + .7 * glow) + .16 * gloss;
        }
        gl_FragColor = vec4(color, 1.);
    }
`;

export const glowVertex = /* glsl */`
    varying vec2 vAt;
    void main() {
        vAt = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
`;

export const glowFragment = /* glsl */`
    uniform vec3 rim;
    uniform float glow;
    varying vec2 vAt;
    void main() {
        float fall = max(0., 1. - dot(vAt, vAt));
        vec4 light = sRGBTransferOETF(vec4(rim * fall * fall * fall * (.012 + .05 * glow), 1.));
        // So dark a gradient has fewer shades than pixels: scatter them, by up to
        // half a shade as the target stores it, so it does not band.
        float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        light.rgb = max(light.rgb + (noise - .5) / 255., 0.);
        gl_FragColor = sRGBTransferEOTF(light);
    }
`;

export const starVertex = /* glsl */`
    uniform float travel, trail, turn, twist, pixels, sparkle;
    attribute float seed;
    attribute float age;    // 0 at the star, 1 at the end of its trail
    varying float vLight;
    varying float vAge;
    void main() {
        vec3 p = position;
        p.z = mod(p.z + travel, STAR_DEPTH) - STAR_DEPTH;
        float near = 1. + p.z / STAR_DEPTH;
        // Where the star was a moment ago: farther off, and not yet turned as far.
        p.z -= age * trail;
        float angle = turn - age * twist;
        p.xy = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * p.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        gl_PointSize = pixels * (1.4 + 2.2 * near * seed);
        // Fade in from the distance, and out again before reaching the blob.
        vLight = smoothstep(0., .35, near) * (1. - smoothstep(.8, .95, near))
            * (.2 + .5 * seed + sparkle * fract(seed * 57.));
        vAge = age;
    }
`;

export const starFragment = /* glsl */`
    varying float vLight;
    varying float vAge;
    void main() {
        #ifdef TRAIL
            float shape = TRAIL * pow(max(0., 1. - vAge), TRAIL_FADE);
        #else
            vec2 d = gl_PointCoord * 2. - 1.;
            float shape = max(0., 1. - dot(d, d));
        #endif
        gl_FragColor = vec4(vec3(.85, .92, 1.) * vLight * shape, 1.);
    }
`;
