/*
    Christmas.js - rising tongues of flame and soft, depth-tested lights.
    Copyright © 2021 Anthony Stellato
*/

export const fireVertex = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
`;

// Keep the steam rooted at the rim and the lunar disc circular on oblique views.
export const billboardVertex = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        vec4 center = modelViewMatrix * vec4(0.,0.,0.,1.);
        center.xy += position.xy;
        gl_Position = projectionMatrix * center;
    }
`;

// A storybook moon: the maria survive only as soft, warm shapes on a
// glowing cream disc with a brighter rim and a wide halo.
export const moonFragment = `
    varying vec2 vUv;
    uniform sampler2D lunarMap;
    void main() {
        vec2 p = (vUv-.5)*7.;
        float r = length(p);
        float edge = 1.-smoothstep(.95,1.04,r);
        vec3 detail = texture2D(lunarMap,clamp(.5+.492*p,.01,.99),1.4).rgb;
        float shade = smoothstep(.2,.9,dot(detail,vec3(.33)));
        vec3 surface = mix(vec3(.62,.6,.56),vec3(1.,.97,.88),.2+.8*shade);
        surface = mix(surface,vec3(1.,.99,.93),.3*smoothstep(.55,1.,r));
        float haze = exp(-1.7*max(0.,r-1.))*(1.-smoothstep(2.6,3.5,r));
        vec3 sky = mix(vec3(.44,.6,1.),vec3(.9,.9,.85),.45*exp(-3.*max(0.,r-1.)));
        gl_FragColor = vec4(mix(sky,surface,edge),max(edge,.46*haze));
        #include <colorspace_fragment>
    }
`;

// Frost grows from the corners and lower edge of each pane in feathery
// fronds, catching a little firelight. Panes are cols x rows cells of the plane.
export const frostFragment = `
    varying vec2 vUv;
    uniform vec2 size, panes;
    uniform float warmth, seed;
    float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float fbm(vec2 p) {
        float n = 0., a = .5;
        for (int i = 0; i < 5; i++) {
            n += a*noise(p);
            p = mat2(1.6,1.2,-1.2,1.6)*p;
            a *= .5;
        }
        return n;
    }
    void main() {
        vec2 cell = vUv*panes;
        vec2 f = fract(cell);
        vec2 pane = size/panes;
        vec2 world = vUv*size;
        // Distance in metres to the nearest side of the pane; frost banks up
        // on the sill and in the corners.
        vec2 d = min(f,1.-f)*pane;
        float rim = min(min(d.x,d.y),f.y*pane.y*.7);
        float corner = 1.-smoothstep(0.,.26,length(d));
        vec2 q = world*11.+seed*13.+floor(cell)*7.1;
        float warp = fbm(q*.35);
        float reach = .018+.05*warp+.16*corner*fbm(q*.6+3.)+.03*(1.-smoothstep(0.,.3,f.y*pane.y));
        float frost = 1.-smoothstep(reach*.45,reach,rim+.02*(fbm(q*2.7)-.5));
        // Crystals: fine ridges that branch out from the frost line.
        float ridge = 1.-abs(2.*fbm(q*vec2(2.3,1.6)+warp*4.)-1.);
        float fern = pow(ridge,9.)*(1.-smoothstep(reach,reach*2.6,rim));
        float grain = fbm(q*5.);
        float density = clamp(frost*(.38+.42*grain)+fern*.5+.025,0.,1.);
        float glint = step(.988,hash(floor(world*300.)))*max(frost,fern);
        vec3 color = mix(vec3(.78,.86,.97),vec3(1.,.84,.64),.18+.26*warmth);
        gl_FragColor = vec4(color+glint*.7,density*.78);
        #include <colorspace_fragment>
    }
`;

// Steam puffs: soft lumpy discs, lit warmly from above, that thin as they grow.
export const puffVertex = `
    attribute float size, alpha, seed;
    varying float vAlpha, vSeed;
    uniform float height;
    void main() {
        vAlpha = alpha;
        vSeed = seed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_PointSize = max(1., size * height * projectionMatrix[1][1] / (2.*gl_Position.w));
    }
`;

export const puffFragment = `
    varying float vAlpha, vSeed;
    void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float r = length(p), a = atan(p.y,p.x);
        float lobes = .78+.09*sin(5.*a+6.3*vSeed)+.06*sin(9.*a-11.*vSeed)+.04*sin(14.*a+vSeed*20.);
        float body = 1.-smoothstep(.3*lobes,lobes,r);
        float light = clamp(.55-.6*p.y-.25*p.x,0.,1.);
        vec3 color = mix(vec3(.6,.57,.56),vec3(1.,.96,.9),light);
        gl_FragColor = vec4(color,body*vAlpha);
    }
`;

export const steamFragment = `
    varying vec2 vUv;
    uniform float age, warmth;
    void main() {
        float h = vUv.y/(.62+.37*warmth);
        float vapor = 0.;
        for (int i=0; i<3; i++) {
            float phase = float(i)*2.09;
            float flow = 8.*vUv.y-age+phase;
            float bend = sin(flow+.7*sin(flow*1.6+phase))+.38*cos(flow*2.7);
            float x = vUv.x-.5-.088*sin(phase)-(.025+.085*h)*bend;
            float width = .021+.075*h;
            vapor += exp(-x*x/(width*width))*(.6+.38*sin(1.33*flow+phase));
        }
        float fade = smoothstep(0.,.09,h)*(1.-smoothstep(.18,1.,h));
        gl_FragColor = vec4(.94,.94,1.,min(.55,vapor*fade*(.22+.25*warmth)));
    }
`;

// Soft contact shadows on the floor and chimney without a shadow-map pass.
export const shadowVertex = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
    }
`;

export const shadowFragment = `
    varying vec2 vUv;
    void main() {
        gl_FragColor = vec4(.04,.01,.01,.76*(1.-smoothstep(.15,.5,length(vUv-.5))));
    }
`;

export const fireFragment = `
    varying vec2 vUv;
    uniform float flowTime, bass, layer;
    float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float turbulence(vec2 p) {
        mat2 turn = mat2(1.81,1.04,-1.04,1.81);
        float n = .55*noise(p);
        p = turn*p;
        n += .27*noise(p);
        p = turn*p;
        return n+.13*noise(p)+.05*noise(turn*p);
    }
    void main() {
        float t = flowTime*(1.46+layer*.27)+layer*17.;
        float x = vUv.x*2.-1.;
        float y = vUv.y/(.49+.72*bass+.09*layer);
        // Advect two scales of eddies up the fire. The envelope pulls the
        // tips inward while the roots stay attached to the ember bed.
        vec2 p = vec2(3.8*x, 3.3*y-t);
        float curl = turbulence(p+vec2(.13*t,0.))-.5;
        vec2 flow = p + vec2(curl*(.45+2.7*y),curl*.68);
        float tongues = turbulence(flow*vec2(2.9,1.2)+vec2(0.,-t));
        // Hot pockets between logs feed individual jets. Break their edges
        // into thin folded sheets instead of a solid white center.
        float jets = noise(vec2(x*5.2+layer+.62*curl,t*.52));
        float fuel = .45+.45*jets-.33*x*x;
        float heat = fuel-y+.89*(tongues-.5)+.46*curl;
        float sheet = noise(flow*vec2(4.5,2.)-vec2(0.,t*.38));
        float body = smoothstep(-.036,.068,heat)*(.58+.42*smoothstep(.22,.58,sheet));
        // Front wisps stay translucent, revealing the charred wood underneath.
        body *= mix(1.,smoothstep(.41,.72,tongues),layer);
        float fringe = exp(-12.*abs(heat));
        vec3 flame = mix(vec3(1.,.19,.006),vec3(1.,.91,.54),smoothstep(.01,.43,heat));
        flame *= mix(vec3(1.),vec3(1.,.44,.08),layer*layer);
        vec3 light = flame*body + vec3(.52,.18,.012)*fringe;
        light += vec3(.38,.095,.006)*exp(-2.6*x*x-3.5*y);
        float edge = smoothstep(0.,.085,vUv.y)*(1.-smoothstep(.76,1.,max(abs(x),vUv.y)));
        gl_FragColor = vec4(light,edge*mix(.97,.52,layer)*(.77+.36*bass));
    }
`;

// A very light lens falloff and dither, without another screen render target.
export const lensVertex = `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy,0.,1.);
    }
`;

export const lensFragment = `
    varying vec2 vUv;
    void main() {
        vec2 p = (vUv-.5)*vec2(1.38,1.14);
        float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float edge = smoothstep(.08,.94,dot(p,p));
        gl_FragColor = vec4(vec3(.25*grain),.047+.29*edge);
    }
`;

export const candleFragment = `
    varying vec2 vUv;
    uniform float time, mid, phase;
    void main() {
        float t = time+phase;
        float y = vUv.y;
        float sway = .12*sin(t*4.3)+.07*sin(t*8.6+phase)+.034*sin(t*19.);
        float x = 2.*vUv.x-1.-sway*y*y*(1.+mid);
        float h = y/(.61+.04*sin(t*6.)+.36*mid);
        float radius = .43*pow(max(0.,sin(3.14159*min(h,1.))),.57)*(1.12-.95*h);
        float d = abs(x)-radius;
        float mask = smoothstep(0.,.08,h)*(1.-smoothstep(.91,1.,h));
        vec3 color = mix(vec3(.23,.41,.88),vec3(1.,.59,.055),smoothstep(.03,.24,h));
        color += vec3(.8,.52,.76)*smoothstep(.0,.13,-d)*smoothstep(.09,.31,h);
        vec3 glow = vec3(.42,.17,.025)*exp(-5.*abs(x)-3.*abs(h-.35));
        gl_FragColor = vec4(color*(1.-smoothstep(-.032,.04,d))+glow, mask);
    }
`;

export const glowVertex = `
    attribute float size;
    attribute vec3 tint;
    varying vec3 vTint;
    varying float flake;
    uniform float height;
    void main() {
        vTint = tint;
        flake = step(size,0.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_PointSize = max(1., abs(size) * height * projectionMatrix[1][1] / (2.*gl_Position.w));
    }
`;

export const glowFragment = `
    varying vec3 vTint;
    varying float flake;
    void main() {
        vec2 uv = abs(gl_PointCoord-.5)*2.;
        float r = length(uv);
        float halo = pow(max(0.,1.-r),3.);
        float core = exp(-r*r*175.);
        float star = exp(-min(uv.x,uv.y)*40.-r*5.);
        vec3 glow = vTint*(.23*halo + core + star*.34) + core*core*.45;
        gl_FragColor = vec4(mix(glow, vTint*(1.-smoothstep(.1,1.,r)),flake),1.);
    }
`;
