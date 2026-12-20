/*
    Polyworld.js - relief and light on the faceted map. Swell is continuous
    at the corners, while a beat lifts each whole triangle as one piece.

    Copyright © 2021 Anthony Stellato
*/

const common = /* glsl */`
    uniform float uFlow;
    uniform vec3 uBands;
    varying vec3 vPoint;
    varying vec4 vSurface;
    varying vec3 vLight;
    varying float vFacet;
`;

// The beat fronts, shared with anything that stands on the ground or water.
const groundRipple = /* glsl */`
    uniform vec4 uWaves[WAVE_COUNT];

    vec2 nearestCopy(vec2 delta) {
        return delta - MAP_SIZE * round(delta / MAP_SIZE);
    }

    float ripple(vec2 center) {
        // Unwrap both the face and the source about the camera. Wrapping
        // their separation instead would reflect a distant wave mid-view.
        vec2 relative = nearestCopy(center - cameraPosition.xz);
        float sum = 0.;
        for (int i = 0; i < WAVE_COUNT; i++) {
            vec4 w = uWaves[i];
            if (w.w == 0.) continue;
            vec2 d = relative + nearestCopy(cameraPosition.xz - w.xy);
            float r = length(d) - WAVE_RADIUS - w.z*WAVE_SPEED;
            float envelope = smoothstep(0., .08, w.z)*(1.-smoothstep(.55*WAVE_LIFE, WAVE_LIFE, w.z));
            sum += w.w * envelope * (1.-smoothstep(0.,WAVE_WIDTH,abs(r)));
        }
        // Let nearby crests reinforce each other without a sudden spike.
        return sum * inversesqrt(1. + .24*sum*sum);
    }
`;

// Night: dim everything, then light it where a shaft of moonlight passes
// and in warm pools under the nearest lanterns that fade as they rise.
// Off by day, so the daylight palettes are untouched.
const nightLight = /* glsl */`
    uniform vec4 uLights[LIGHT_COUNT];
    uniform vec4 uMoon[SHAFT_COUNT];
    uniform vec3 lantern, moon;
    uniform float night;
    // Each shaft leans toward the moon, which stands where the sun does.
    const vec2 moonSlant = vec2(-.46, -.42) / .78;

    vec3 nightLight(vec3 color, vec3 p, vec3 n) {
        if (night == 0.) return color;
        color *= 1. - MOON_DIM*night;
        float shafts = 0.;
        for (int i = 0; i < SHAFT_COUNT; i++) {
            vec4 m = uMoon[i];
            if (m.w == 0.) continue;
            float d = length(p.xz - m.xy - moonSlant*p.y);
            shafts += m.w * (1. - smoothstep(.55*m.z, m.z, d));
        }
        color += night*shafts*moon*(MOON_LIFT*color + .03);
        float sum = 0.;
        for (int i = 0; i < LIGHT_COUNT; i++) {
            vec4 l = uLights[i];
            if (l.w == 0.) continue;
            vec3 d = l.xyz - p;
            float r2 = dot(d,d);
            float facing = .35 + .65*max(0., dot(n, d*inversesqrt(r2)));
            sum += l.w * facing / (1. + LIGHT_FALLOFF*r2);
        }
        return color + night*sum*lantern*(LIGHT_TINT*color + LIGHT_GLOW);
    }
`;

const polyVertex = /* glsl */`
    ${common}
    attribute vec4 surface;
    attribute float facet;
    attribute vec2 faceCenter;
    uniform vec2 uWind;
    uniform vec4 uDecks[DECK_COUNT];
    uniform sampler2D uShadow;
    ${groundRipple}

    void main() {
        vec3 p = (modelMatrix * vec4(position,1.)).xyz;
        vec2 center = faceCenter + modelMatrix[3].xz;
        bool isCloud = surface.x == 4.;
        vSurface = surface;
        if (isCloud) {
            // offset, wind multiple, extra threshold. Upper decks read the
            // field transposed so they don't repeat the deck below.
            vec4 deck = uDecks[int(surface.z)];
            vec2 at = center - uWind*deck.z + deck.xy;
            if (surface.z > .5) at = at.yx;
            float density = texture2D(uShadow,(at+.5)/MAP_SIZE).r * (255./64.);
            float edge = CLOUD_THRESHOLD + deck.w + surface.y*CLOUD_STEP + .06*facet;
            float growth = smoothstep(edge-CLOUD_GROWTH,edge+CLOUD_GROWTH,density);
            if (growth == 0.) {
                gl_Position = vec4(2.,2.,2.,1.);
                return;
            }
            p.xz = mix(center,p.xz,growth);
            vSurface.z = density;
        }
        vec2 uv = p.xz * (6.28318530718 / MAP_SIZE);
        float wave = 0.;
        float breeze = sin(dot(uv,vec2(8.,5.)) + uFlow*.68)
            + .6*sin(dot(uv,vec2(-7.,14.)) + uFlow*.83);
        float textureWave = sin(dot(uv,vec2(28.,13.)) + uFlow*1.6)
            + .5*cos(dot(uv,vec2(-37.,33.)) + uFlow);
        float shade = smoothstep(.16,.5,texture2D(uShadow,(p.xz-uWind+vec2(-2.,1.5))/MAP_SIZE).r);
        float hill = smoothstep(.1,5.,surface.z);
        if (isCloud) {
            p.y += .14*breeze;
        } else {
            wave = ripple(center);
            // Water sits on integers. The bank offset identifies turf on
            // both ends of a wall, including terraces below sea level.
            float dry = step(BANK*.5,fract(position.y));
            float grassHeight = hill*(1.17 + .39*breeze + .12*textureWave);
            float waterHeight = (.046 + .062*uBands.x)*textureWave;
            p.y += .13*breeze + mix(waterHeight,grassHeight,dry) + wave*WAVE_HEIGHT;
        }
        vPoint = p;
        vLight = vec3(breeze, wave, shade);
        vFacet = facet;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    }
`;

const polyFragment = /* glsl */`
    ${common}
    uniform vec3 deep, sea, shoal, grove, grass, sunlit, sand, cloud, shade, haze;
    ${nightLight}

    void main() {
        vec3 n = normalize(cross(dFdx(vPoint),dFdy(vPoint)));
        vec3 eye = normalize(cameraPosition - vPoint);
        vec3 sun = normalize(vec3(-.46, .78, -.42));
        float tilt = dot(n,sun);
        float breeze = vLight.x, crest = max(0.,vLight.y);
        float kind = vSurface.x, h = vSurface.y;
        float rise = dFdy(h);
        float coast = vSurface.z, ledge = vSurface.w;
        vec3 color;
        if (kind < .5) {
            float shelf = exp(-.48*max(0.,-coast));
            float surf = exp(-2.3*abs(ledge));
            color = mix(deep,sea,clamp(.24 + .18*breeze + .8*shelf + .14*uBands.x,0.,1.));
            color = mix(color,shoal,.67*shelf + .18*surf);
            color *= .28 + .85*tilt + .115*vFacet;
            float shine = max(0.,dot(n,normalize(sun+eye)));
            color += cloud*(.035 + .15*uBands.z)*pow(shine,36.);
            color += shoal*surf*(.36+.14*breeze);
            color += sand*.28*pow(shelf,4.);
        } else if (kind < 1.5) {
            float hill = smoothstep(0.,5.,coast);
            color = mix(grove,grass,clamp(.36+.44*hill+.22*breeze,0.,1.));
            color = mix(color,sunlit,hill*smoothstep(.15,1.9,breeze)*.66);
            color *= .25 + .92*tilt + .10*vFacet;
            if (h > .5) color = sand*(1.12+.09*vFacet+.13*breeze);
        } else if (kind < 2.5) {
            // Thin band of light between the overhang and its shadow.
            float rim = (1.-h)*vFacet;
            color = mix(deep,grove,.31+.53*tilt)*(.36+.51*h);
            color += grass*.22*smoothstep(.35,1.,h);
            color += sand*(1.65+.65*uBands.y)*(1.-smoothstep(.10,.19,rim))*smoothstep(.0,.035,rim);
        } else if (kind < 3.5) {
            float strand = dot(vPoint.xz,vec2(84.,127.))*(6.28318530718/MAP_SIZE);
            float stream = sin(strand + .38*sin(7.*h+uFlow*3.));
            float rush = sin(strand*3. + h*h*12. + uFlow*6.);
            float foam = pow(abs(2.*h-1.),4.) + .42*smoothstep(.82,1.,rush)*(1.-h);
            color = mix(sea,shoal,.32+.21*stream+.09*rush+.18*tilt);
            color += cloud*(.06+.55*foam+.075*stream+.045*rush);
            color *= .94 + .12*step(fract(vPoint.x + vPoint.z),h);
        } else if (kind < 4.5) {
            color = mix(shade,cloud,clamp(.03 + .18*h + .21*(coast-1.) + .08*breeze,0.,1.));
            color *= .43+.63*tilt+.028*vFacet;
        } else {
            // Either neighbour can be higher. Catch light at the top
            // of the exposed face and leave its foot in shadow.
            float lip = smoothstep(.5,1.,rise > 0. ? h : 1.-h);
            float land = step(5.5,kind);
            color = mix(deep,grove,land)*(.74+.4*tilt);
            color += mix(shoal,sunlit,land)*(.10+.26*lip)*crest;
        }
        if (kind < 3.5) {
            // Separate terraces visually even when the drop faces away.
            color *= 1. + .05*vPoint.y;
            color *= mix(vec3(1.),vec3(.46,.61,.8),vLight.z);
            color += mix(shoal, sunlit, step(.5,kind))*.22*crest;
        }
        color += cloud*crest*crest*.09;
        color = nightLight(color, vPoint, n);
        float depth = length(cameraPosition-vPoint);
        color = mix(color,haze,.37*smoothstep(21.,58.,depth));
        gl_FragColor = vec4(color,1.);
    }
`;

export { polyVertex, polyFragment, groundRipple, nightLight };
