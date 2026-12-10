/*
    ParticleLoom.js - braided light paths and their eclipsed stellar backdrop.
    Copyright © 2021 Anthony Stellato
*/

export const orbitVertex = /* glsl */`
    uniform float phase, time, folds, pixels;
    uniform vec2 fit;
    uniform vec3 bands, motion, cold, warm;
    attribute float age;
    varying vec3 tint;
    varying float opacity;
    void main() {
        // All vertices of a wake share its head's seed. Age samples earlier
        // angles on the same curve rather than smearing the whole framebuffer.
        float strand = floor(position.y * 5.);
        float grain = fract(position.y * 5.) - .5;
        float t = position.x + phase - age * (.08 + .19 * position.z);
        float twist = folds * t + strand * 1.25664 + time * .16 + grain * .44;
        // The outer filaments fly past the lens; inner ones stay wrapped around the star.
        float reach = smoothstep(.16, .95, position.z) * motion.x;
        float tube = .23 + .20 * motion.y;
        float radius = .90 + 1.50 * reach + tube * cos(twist) + grain * .16;
        vec3 p = vec3(radius * cos(t), radius * sin(t), (tube + .85 * reach) * sin(twist));
        float tilt = .87 + .12 * sin(time * .12);
        p.yz = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p.yz;
        p.xy = mat2(.96, .28, -.28, .96) * p.xy;
        vec4 eye = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * eye;
        float distanceToEye = max(.1, -eye.z);
        float magnification = clamp(2. / distanceToEye, .45, 4.);
        float glint = pow(.5 + .5 * sin(t * 7. + twist + 27. * position.z), 8.);
        gl_PointSize = max(2., magnification * pixels * (.003 + .008 * position.z + .009 * bands.z * glint));
        tint = mix(cold, warm, smoothstep(-.8, .8, sin(twist + t * 2.)));
        float voice = .5 + .5 * cos(strand * 1.25664 + grain);
        float bassBlue = bands.x * voice;
        float treblePink = bands.z * (1. - voice);
        vec3 accent = (bassBlue * vec3(.08, .31, 1.) + treblePink * vec3(1., .09, .55))
                    / max(.001, bassBlue + treblePink);
        tint = mix(tint, accent, smoothstep(.03, .76, bassBlue + treblePink));
        tint = mix(tint, vec3(1., .96, .89), glint * (.25 + .65 * bands.z));
        vec2 sky = gl_Position.xy / (distanceToEye * fit);
        float visibility = distanceToEye > length(cameraPosition) ? smoothstep(.203, .219, length(sky)) : 1.;
        opacity = visibility * clamp(.66 * magnification, .3, 1.) * (1. - age) * (.55 + .45 * position.z);
    }
`;

export const lightFragment = /* glsl */`
    varying vec3 tint;
    varying float opacity;
    void main() {
        #ifdef PARTICLE_HEAD
            vec2 d = gl_PointCoord * 2. - 1.;
            float light = max(0., 1. - dot(d, d));
            vec3 core = mix(tint, vec3(1., .96, .90), .65 * pow(light, 12.));
            gl_FragColor = vec4(core, opacity * light * light);
        #else
            gl_FragColor = vec4(tint, opacity * .72);
        #endif
    }
`;

export const skyVertex = /* glsl */`
    uniform vec2 fit;
    varying vec2 sky;
    varying vec3 worldRay;
    void main() {
        sky = position.xy / fit;
        // Undo perspective and camera rotation so distant stars keep their world bearings.
        vec3 eyeRay = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.);
        worldRay = eyeRay * mat3(viewMatrix);
        gl_Position = vec4(position.xy, .99, 1.);
    }
`;

export const skyFragment = /* glsl */`
    uniform float time, beatAge, beatPower;
    uniform vec3 bands, cold, warm;
    varying vec2 sky;
    varying vec3 worldRay;
    void main() {
        float r = length(sky);
        float angle = atan(sky.y, sky.x + .00001);
        float veil = sin(angle * 5. + r * 9. - time * .4 + 1.6 * sin(3. * angle + time * .22));
        vec3 plasma = mix(cold, warm, .5 + .5 * cos(angle - time * .13));
        float limb = r - .21;
        float outer = smoothstep(-.004, .008, limb);
        float rays = .45 + .55 * pow(.5 + .5 * veil, 3.);
        float corona = exp(-abs(limb) * 13.) * rays * (.34 + .25 * bands.x);
        float edge = exp(-abs(limb) * 170.) * (.75 + .25 * veil);
        float wave = exp(-abs(limb - beatAge * .79 - .018 * veil) * 36.)
                   * exp(-beatAge * 1.7) * beatPower;
        vec3 space = vec3(.012, .018, .043);
        space += plasma * (.07 + .07 * veil) * exp(-r * 1.9);
        vec3 ray = normalize(worldRay);
        float dustLane = ray.y + .32 * ray.x + .18 * sin(5. * ray.z + 2. * ray.x);
        float dust = exp(-8. * abs(dustLane)) * (.65 + .35 * sin(9. * ray.x - 4. * ray.z));
        space += vec3(.08, .055, .15) * dust;
        vec2 sphereUV = vec2(atan(ray.x, ray.z) / 6.2831853 + .5, asin(clamp(ray.y, -1., 1.)) / 3.1415927 + .5);
        vec2 starGrid = sphereUV * vec2(640., 320.);
        vec2 cell = floor(starGrid);
        cell.x = mod(cell.x, 640.);
        float star = fract(sin(dot(cell, vec2(41.7, 17.3))) * 4375.18);
        float speck = max(0., 1. - 2. * length(fract(starGrid) - .5));
        space += step(.985, star) * speck * (.50 + .15 * sin(time + star * 900.));
        vec3 color = mix(vec3(.015, .012, .034), space, outer);
        color += plasma * (outer * corona + .62 * edge);
        color += outer * wave * mix(plasma, vec3(1., .83, .95), .35) * 1.6;
        color += vec3(1., .85, .66) * .52 * edge;
        gl_FragColor = vec4(color, 1.);
    }
`;
