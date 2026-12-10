/*
    WitnessVault.js - ray marches the vault of faces and paints it.

    map() is the place itself: pillars on a square lattice, each one opening
    into the ceiling and the floor like a fan vault, with four faces carved at
    eye level. Folding space around a pillar's diagonal grows a smaller pillar
    there, and folding again around that one grows a third: the recursion costs
    two additions per generation instead of geometry.

    The rest is paint. Nothing in here is lit physically; it is drawn the way
    the subject was painted, as flat glowing enamel with a white line around
    every silhouette.

    Copyright © 2021 Anthony Stellato
*/

import { FACE_BOTTOM, FACE_TOP } from '../scenes/WitnessFace.js';

const vaultVertex = `
uniform vec2 lens;
uniform mat3 view;
varying vec3 ray;
void main() {
    ray = view*vec3(position.xy*lens,-1.0);
    gl_Position = vec4(position.xy,0.0,1.0);
}`;

const vaultFragment = `
precision highp float;
#define PI 3.14159265
uniform sampler2D faceMap;
uniform vec3 ramp[5], jewel, fog, lightColor, eye;
uniform float flow, middle, high, pulse, wave, oculus, pixel;
varying vec3 ray;

const float HALF_STOREY = STOREY*0.5;
const float SPRING = 0.45;    // where the crown leaves the head
const float NECK = -1.05;     // where the neck starts to spread into the floor
const float TILES = 32.0;     // around a pillar
// The next generations: how far out along the diagonal, how high, how large.
const vec3 CHILD = vec3(0.92,-1.52,0.40);
const vec3 GRANDCHILD = vec3(0.84,-1.99,0.19);

// ---- the place ----

float storey(float y) { return mod(y+HALF_STOREY-0.05,STOREY)-HALF_STOREY+0.05; }
vec2 pillar(vec2 p) { return mod(p,SPACING)-SPACING*0.5; }
// Into the eighth of the plane where a face looks along +y.
vec2 fold(vec2 p) { p = abs(p); return p.x>p.y ? p.yx : p; }

// How far up the crown (or down the skirt) a height is: 0 at the trunk, 1 at the slab.
float spread(float y) {
    return y>SPRING ? (y-SPRING)/(HALF_STOREY-SPRING-0.05)
        : y<NECK ? (NECK-y)/(HALF_STOREY+NECK-0.15) : 0.0;
}

float vault(float r, float y) {
    vec2 radii = vec2(mix(4.25,3.76,smoothstep(0.30,0.62,y)),
        y>0.0 ? HALF_STOREY-SPRING-0.05 : HALF_STOREY+NECK-0.15);
    vec2 e = vec2(max(4.85-r,0.35)/radii.x,spread(y));
    float k = length(e);
    return k*(1.0-k)/length(e/radii);
}

float face(vec2 q, float y) {
    float v = (y-(${FACE_BOTTOM.toFixed(2)}))/${(FACE_TOP-FACE_BOTTOM).toFixed(2)};
    return (q.y-texture2D(faceMap,vec2(min(q.x/max(q.y,0.02),1.0),clamp(v,0.0,1.0))).r)*0.55;
}

// Unrolls a pillar into square cells: x around it, y out along the crown and skirt.
vec2 unroll(vec2 c, float y, float r) {
    float k = TILES/(2.0*PI);
    float s = spread(y);
    float out_ = 6.0*clamp(y,NECK,SPRING)
        + sign(y)*k*(step(0.0001,s)*(log(max(r,0.3)/(y>0.0 ? 0.95 : 0.60))+0.9*s));
    return vec2(atan(c.y,c.x+1e-5)*k,out_-0.35*flow*sign(y+0.3));
}

float smin(float a, float b, float k) {
    float h = max(k-abs(a-b),0.0)/k;
    return min(a,b)-h*h*k*0.25;
}

// A smaller head on its own neck, in the frame of its pillar.
float bust(vec2 q, float y, vec3 at) {
    float v = (y-at.y)/at.z;
    float l = length(q)/at.z;
    float body = l-mix(0.50,0.80,smoothstep(-0.6,0.6,v));
    // A pointed crown of cells of its own, closing over the brow.
    float crown = max(l+0.16*max(v-0.42,0.0)+0.42*max(v-0.42,0.0)*max(v-0.42,0.0)-1.07,0.42-v)*0.85;
    return min(max(min(face(q/at.z,v),body),v-0.6),crown)*at.z;
}

// x: distance. y: what is nearest, 0 the vault or the generation of the face.
vec2 map(vec3 p, float detail) {
    vec2 c = pillar(p.xz);
    float y = storey(p.y);
    vec2 q = fold(c);
    float r = length(q);
    float shell = vault(r,y);
    vec2 q1 = fold(q-CHILD.x);
    float busts = bust(q1,y,CHILD);
    vec2 q2 = fold(q1-GRANDCHILD.x);
    busts = min(busts,bust(q2,y,GRANDCHILD));
    float body = smin(shell,busts,0.22);
    if (detail>0.0 && body<0.12) {
        // Quilt the cells, then quilt the quilting.
        vec2 w = sin(PI*unroll(c,y,r));
        float quilt = w.x*w.x*w.y*w.y;
        w = 2.0*w*sqrt(max(vec2(0.0),1.0-w*w));
        w = 2.0*w*(1.0-2.0*w*w);
        body += detail*(0.024+0.018*pulse+0.014*middle)*r*smoothstep(0.02,0.4,spread(y))*smoothstep(0.0,0.5,busts-shell)*(quilt+0.10*w.x*w.x*w.y*w.y);
    }
    float head = face(q,y);
    float d = smin(body,head,0.06);
    float hole = oculus-length(mod(p.xz+SPACING*0.5,SPACING)-SPACING*0.5);
    d = max(d,hole);
    return vec2(d,head<body ? 1.0 : 0.0);
}

// ---- the paint ----

vec3 stoneAt(float t) {
    float k = clamp((t-4.5)/6.0,0.0,3.999);
    int i = int(k);
    return mix(ramp[i],ramp[i+1],smoothstep(0.15,0.85,k-float(i)));
}

float hash(vec2 p) { return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }

// A wheeling galaxy. The spiral is logarithmic, so it looks the same however
// far in it is seen, and turning it also pulls it inward.
vec3 galaxy(vec2 p, float seed, float soft) {
    float r = length(p)+1e-4;
    float turn = flow*(seed>0.5 ? 1.0 : -1.0)*(1.2+seed);
    float a = (seed>0.5 ? 1.0 : -1.0)*atan(p.y,p.x+1e-5);
    float arms = 0.5+0.5*sin(2.0*a+5.5*log(r)+abs(turn)*1.6+6.28*seed);
    float fine = 0.5+0.5*sin(5.0*a+13.0*log(r)-abs(turn)*1.1);
    arms = mix(pow(arms,1.6)*(0.65+0.55*fine),0.4,soft);
    vec3 night = jewel*0.22;
    vec3 color = mix(night,jewel*1.1+vec3(0.10,0.16,0.22),arms*exp(-2.2*r));
    color += (0.55*vec3(0.75,0.86,1.0)+0.4*high)*arms*exp(-9.0*r);
    color += vec3(0.95,0.97,1.0)*exp(-95.0*r*r)*(0.8+pulse);
    vec2 speck = p*30.0;
    float star = step(0.975,hash(floor(speck)+seed))*smoothstep(0.30,0.05,length(fract(speck)-0.5));
    return color+star*(1.0-soft)*0.8*(0.5+0.5*sin(flow*5.0+90.0*p.x));
}

// Positive inside the ragged opening of a cell. Tongues of flame lean in from its rim.
float opening(vec2 p, float reach, float sway) {
    vec2 a = abs(p);
    float along = a.x>a.y ? p.y : p.x;
    float tongue = abs(fract(along*7.0+sway)-0.5)*2.0;
    float bite = a.y>a.x ? 0.105 : 0.055;
    return reach-bite*tongue*tongue-max(a.x,a.y);
}

vec3 gem(vec2 p, float size, float soft, vec3 base) {
    p /= size;
    float lens = abs(p.x)*1.35+p.y*p.y*0.85;
    float r = length(p*vec2(1.0,0.86));
    vec3 color = mix(lightColor*0.95,vec3(0.01,0.16,0.06),smoothstep(0.56,0.44,r));
    color += vec3(0.08,0.36,0.14)*smoothstep(0.20,0.0,abs(r-0.36))*0.6;
    color = mix(color,vec3(0.01),smoothstep(0.26,0.20,r));
    color += 0.9*smoothstep(0.14,0.04,length(p-vec2(0.13,0.17)));
    color = mix(color,base*0.12,smoothstep(0.80,0.95,lens));
    return mix(color,base,smoothstep(1.0,1.15+soft,lens));
}

// shine: how brightly the cell is lit from behind. w: cells covered by a pixel.
vec3 cells(vec2 uv, vec3 stone, float shine, float aged, float w) {
    vec2 flat_ = uv;
    uv += (0.05+0.06*middle)*sin(uv.yx*1.7+vec2(flow*1.3,flow));
    vec2 id = floor(uv);
    vec2 p = uv-id-0.5;
    float seed = hash(mod(id,TILES));
    float spin = 0.16*sin(flow*0.9+6.28*seed)*(0.4+middle);
    vec2 g = mat2(cos(spin),-sin(spin),sin(spin),cos(spin))*p;
    float soft = smoothstep(0.05,0.28,w);
    float sway = 0.35*sin(flow*1.4+6.28*seed);
    float win = opening(g,0.352,sway);
    float b = max(abs(p.x),abs(p.y));

    // The tissue between the cells: feathered, dark where it dips, gold along its spine.
    float feather = 0.5+0.5*sin(b*62.0+9.0*sin(atan(p.y,p.x)*4.0+flow)-flow*2.0);
    vec3 web = stone*mix(0.35+0.75*feather,0.72,soft);
    web += (stone*0.6+lightColor*0.14)*exp(-34.0*abs(b-0.485));
    web *= 1.0-0.85*(1.0-soft)*smoothstep(0.06,0.0,abs(win+0.018));
    // The same cells again, a quarter of the size, opening in the tissue.
    vec2 small = fract(uv*4.0)-0.5;
    float pore = opening(small,0.30,sway*2.0)*smoothstep(0.30,0.36,b);
    float tiny = 1.0-smoothstep(0.02,0.10,w);
    web = mix(web,galaxy(small,0.8,1.0)*0.8+0.02,smoothstep(0.0,0.10,pore)*tiny*0.85);

    vec3 sky = galaxy(g,seed,soft);
    sky = mix(sky,vec3(1.35,1.28,1.2)*(0.85+0.2*sin(40.0*length(g)-flow*4.0)*(1.0-soft)),shine);
    sky = mix(sky,sky*0.75+stone*0.25+0.1,aged);
    vec3 color = mix(web,sky,smoothstep(-0.008-0.5*w,0.012+0.5*w,win));

    vec2 knot = fract(uv+0.5)-0.5;
    float blink = 0.75+0.25*sin(flow*0.8+9.0*hash(mod(floor(uv+0.5),TILES)));
    color = mix(gem(knot*vec2(1.0,1.0/blink),0.185,0.0,color),color,smoothstep(0.10,0.22,w));
    vec3 average = mix(stone*0.62+jewel*0.16+0.03,vec3(1.0),0.5*shine);
    return mix(color,average,smoothstep(0.25,0.75,w));
}

vec3 visage(vec2 q, float side, vec3 stone, float w) {
    float crisp = 1.0-smoothstep(0.022,0.075,w);
    vec3 skin = stone*mix(1.05,0.80,smoothstep(0.1,0.9,side));
    // Engraving that crawls: contour lines of a slowly turning field.
    vec2 k = q*vec2(1.0,0.9)-vec2(0.60,-0.30);
    float a = atan(k.y,k.x), l = log(length(k)+0.06);
    float curl = sin(9.0*l+3.0*a-flow*1.3+1.4*sin(5.0*q.y+flow*0.7));
    float lines = smoothstep(0.45,0.95,curl)*smoothstep(0.14,0.34,q.x);
    float field = sin(17.0*q.y+9.0*q.x*q.x+2.2*sin(6.0*q.x-flow)+flow);
    lines = max(lines*0.9,smoothstep(0.80,1.0,field)*0.7*smoothstep(0.30,0.44,q.y));
    skin *= 1.0-0.62*crisp*lines;
    skin += crisp*stone*vec3(0.5,0.7,0.6)*smoothstep(0.1,0.0,abs(curl-0.2))*0.35;

    // Fern fronds on the cheek, the jaw and the temple.
    float frond = abs(sin(8.0*l+2.0*a+flow*0.6));
    float barb = sin(26.0*a+16.0*l+5.0*frond-flow*1.5);
    skin *= 1.0-0.50*crisp*smoothstep(0.25,0.9,barb)*smoothstep(0.75,0.25,frond)*smoothstep(0.16,0.30,q.x)*smoothstep(0.02,-0.12,q.y);
    float plume = sin(34.0*q.x+10.0*sin(5.0*q.y-flow*0.8));
    skin *= 1.0-0.45*crisp*smoothstep(0.3,0.9,plume)*smoothstep(0.42,0.56,q.y);
    float spine = abs(q.x-0.035-0.02*sin(16.0*q.y));
    skin *= 1.0-0.5*crisp*smoothstep(0.022,0.004,spine)*smoothstep(-0.02,0.1,q.y);

    vec2 e = q-vec2(0.42,0.20);
    e.y -= 0.12*e.x;
    float orbit = length(e*vec2(1.0,1.75));
    float lid = abs(e.y)/(0.115+0.02*high)+pow(abs(e.x)/0.275,2.0);
    float rings = sin(orbit*62.0+1.8*sin(3.0*atan(e.y,e.x)+flow)-flow*2.0);
    skin *= 1.0-0.75*crisp*smoothstep(0.1,0.8,rings)*smoothstep(0.52,0.40,orbit)*smoothstep(0.95,1.2,lid);
    skin *= mix(0.25,1.0,smoothstep(0.10,0.34,abs(lid-1.15)));
    float ring = length(e);
    vec3 iris = vec3(1.0,0.86,0.42)*(0.9+0.5*high+0.5*pulse);
    iris = mix(vec3(0.95,0.46,0.04)*(0.8+0.35*sin(atan(e.y,e.x)*18.0+flow*2.0)),iris,smoothstep(0.095,0.12,ring));
    iris *= mix(0.30,1.0,smoothstep(0.0,0.014,abs(ring-0.108)));
    float cross_ = min(abs(e.x)-0.018,abs(e.y)-0.016);
    iris *= mix(0.04,1.0,max(smoothstep(0.0,0.012,cross_),smoothstep(0.07,0.085,ring)));
    iris += exp(-2200.0*dot(e-vec2(-0.03,0.035),e-vec2(-0.03,0.035)));
    skin = mix(iris,skin,smoothstep(0.90,1.02,lid));

    float seam = abs(q.y+0.597+0.03*q.x-0.03*exp(-60.0*q.x*q.x));
    float lips = smoothstep(1.0,0.8,length(vec2(q.x/0.33,(q.y+0.60)/(0.125*(1.0-1.6*q.x*q.x)))));
    skin = mix(skin,stone*vec3(1.0,0.60,0.62)+vec3(0.10,0.0,0.01),0.6*lips);
    skin *= 1.0-0.85*smoothstep(0.020,0.004,seam)*smoothstep(0.36,0.28,q.x);
    skin *= mix(0.15,1.0,smoothstep(0.5,1.1,length((q-vec2(0.115,-0.345))/vec2(0.06,0.028))));

    vec2 leaf = q-vec2(0.46,-0.42);
    leaf = mat2(0.94,0.34,-0.34,0.94)*leaf;
    skin = gem(leaf,0.115,0.0,skin);
    skin = gem(q-vec2(0.0,-0.80),0.07,0.0,skin);
    skin *= mix(0.45,1.0,smoothstep(0.0,0.12,1.0-side));
    return skin;
}

// The pale flame that rises from between the brows.
float flame(vec2 q, float y) {
    float s = (y-0.42)/0.85;
    if (s<0.0 || s>1.0) return 0.0;
    float width = 0.085*sin(PI*pow(s,0.7))*(1.0+0.15*sin(flow*3.0+9.0*s));
    return smoothstep(width+0.012,width-0.012,q.x);
}

vec3 normalAt(vec3 p, float h, float detail) {
    vec2 k = vec2(1.0,-1.0);
    return normalize(k.xyy*map(p+k.xyy*h,detail).x+k.yyx*map(p+k.yyx*h,detail).x
        +k.yxy*map(p+k.yxy*h,detail).x+k.xxx*map(p+k.xxx*h,detail).x);
}

vec3 shade(vec3 p, vec3 rd, float t) {
    float detail = 1.0-smoothstep(5.0,11.0,t);
    vec3 n = normalAt(p,0.0012*t+0.0015,detail);
    float ndv = max(dot(n,-rd),0.0);
    float light = 0.30+0.85*max(dot(n,normalize(vec3(0.0,0.45,0.0)-rd)),0.0);
    float ao = clamp(map(p+n*0.30,0.0).x/0.30,0.0,1.0);
    light *= 0.45+0.55*ao;

    vec2 c = pillar(p.xz);
    float y = storey(p.y);
    vec2 q = fold(c), q1 = fold(q-CHILD.x), q2 = fold(q1-GRANDCHILD.x);
    float r = length(q);
    vec3 stone = stoneAt(t);
    float px = t*pixel/max(ndv,0.18);
    vec3 color;
    float shell = vault(r,y);
    float d0 = face(q,y);
    vec2 y1 = vec2(y-CHILD.y,y-GRANDCHILD.y)/vec2(CHILD.z,GRANDCHILD.z);
    float d1 = face(q1/CHILD.z,y1.x)*CHILD.z;
    float d2 = face(q2/GRANDCHILD.z,y1.y)*GRANDCHILD.z;
    float k = TILES/(2.0*PI);
    if (d0<shell && d0<min(d1,d2)+0.05) {
        color = visage(vec2(q.x,y),q.x/q.y,stone,px);
        color = mix(color,lightColor,smoothstep(0.045,0.0,shell-d0)*0.75);
    } else if (d1<shell && d1<d2 && abs(y1.x+0.33)<0.80) {
        color = visage(vec2(q1.x/CHILD.z,y1.x),q1.x/q1.y,stone,px/CHILD.z);
    } else if (d2<shell && abs(y1.y+0.33)<0.80) {
        color = visage(vec2(q2.x/GRANDCHILD.z,y1.y),q2.x/q2.y,stone,px/GRANDCHILD.z);
    } else {
        float quarter = cos(4.0*atan(c.y,c.x+1e-5));
        float lit = smoothstep(-0.25,0.85,quarter)*smoothstep(0.62,0.95,y)*smoothstep(2.35,1.35,y);
        color = cells(unroll(c,y,r),stone,lit*(0.80+0.25*high),smoothstep(8.0,24.0,t),px*k/r);
    }
    float spark = flame(q,y)*step(min(d0,shell),0.12)*step(r,1.9);
    color = mix(color,vec3(2.2,2.1,1.9)*(0.8+pulse),spark);
    color *= light*1.25;
    color += (0.06+0.22*pulse)*stone*pow(max(dot(reflect(rd,n),normalize(vec3(0.0,0.7,0.0)-rd)),0.0),12.0);
    color += (stone*0.5+lightColor*0.35)*pow(1.0-ndv,4.0)*0.7;
    // A beat sends a ring of light off into the distance.
    float crest = exp(-0.12*(t-wave)*(t-wave))*exp(-0.03*wave);
    return color+crest*(0.15+0.5*pulse)*(lightColor*0.4+color);
}

void main() {
    vec3 rd = normalize(ray);
    float t = 0.02, d = 1.0, low = 1e3, skim = 0.0, rim = 0.0, haze = 0.0;
    for (int i=0; i<STEPS; i++) {
        float detail = 1.0-smoothstep(5.0,11.0,t);
        d = map(eye+rd*t,detail).x;
        // The gap to a surface closed almost to nothing and has opened wide again:
        // the ray skimmed a silhouette. That is where the white line is drawn.
        if (d<low) { low = d; skim = t; }
        else if (d>6.0*low+0.12) {
            float band = 0.0075*skim+0.004;
            rim = max(rim,smoothstep(band,0.25*band,low)*smoothstep(2.0,5.0,skim)*(1.0-0.65*smoothstep(14.0,34.0,skim)));
            low = d;
        }
        if (d<0.0007*t+0.0005 || t>RANGE) break;
        float step_ = d*0.85;
        haze += step_*exp(-5.0*d)*smoothstep(3.0,14.0,t);
        t += step_;
    }
    t = min(t,RANGE);
    vec3 color = shade(eye+rd*t,rd,t);

    // Distance dissolves into light rather than darkness.
    vec3 stone = stoneAt(t);
    float far = 1.0-exp(-pow(t/38.0,2.4));
    color = mix(color,mix(stone*1.15+0.12*fog,fog*0.95,smoothstep(26.0,56.0,t)),far);
    color += (stone*0.55+fog*0.15)*(1.0-exp(-0.04*haze))*(0.55+0.5*pulse);
    color = mix(color,lightColor*1.5,rim*0.92);

    color = max(vec3(0.0),mix(vec3(dot(color,vec3(0.3,0.5,0.2))),color,1.18));
    // Roll the highlights off and leave the enamel saturated.
    color = color/(1.0+max(vec3(0.0),color-0.75)*0.55);
    gl_FragColor = vec4(max(color,0.0),1.0);
}`;

export { vaultVertex, vaultFragment };
