/*
    ChristmasScene.js - a slow Christmas Eve tour, lit by the music.
    Copyright © 2021 Anthony Stellato
*/

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ThreeVisualizer } from './ThreeVisualizer.js';
import { CHRISTMAS as settings } from '../config.js';
import { buildRoom } from './ChristmasRoom.js';
import { makeMouse } from './HearthMouse.js';
import { makeTrain } from './ToyTrain.js';
import { makeSurprises, seatElf } from './ChristmasVisitors.js';
import {
    fireVertex, fireLayersVertex, fireFragment, candleFragment, glowVertex, glowFragment, lensVertex, lensFragment,
} from '../shaders/Christmas.js';

// Position and gaze share the same knots so a dolly never outruns its subject.
// The frame stays between the bookcase's outer edge and the painting over the
// sideboard (CHRISTMAS.tourBounds): past them the room is bare wall.
const shots = [
    [1.68, 1.18, 10.45, .5, 2.18, 1],
    [2.26, 1.05, 9.8, .7, 2.1, 1],
    [2, 1.32, 6.3, .04, 1.48, 1],
    [.4, 1.65, 5.4, 0, 1.39, 1],
    [-1.4, 2.46, 6.7, -.12, 2.48, 1],
    [-2.6, 2.1, 6.3, -2.9, 2.3, .3],
    [-2.85, 1.6, 5.7, -3.05, 1.15, 1.8],
    [-1.5, 1.8, 7.6, -2, 2.1, .5],
    [-.72, 2.55, 10.3, 0, 2.1, 1],
    [3.45, 2.6, 6.45, 4.15, 2.45, 1.8],
    // In to the snow globe on the tree, and back out.
    [3.65, 2.42, 4.4, 3.8, 2.3, 2.84],
    [2.3, 1.55, 6.6, 2.4, .7, 2.3],
    [5.8, 1.6, 6.8, 2.6, 1.5, 1],
    [3.88, 1.15, 8.5, 1.7, 1.94, 1],
];
const path = offset => new THREE.CatmullRomCurve3(
    shots.map(shot => new THREE.Vector3(...shot.slice(offset, offset+3))), true, 'catmullrom', .42);
const cameraPath = path(0), gazePath = path(3);

class ChristmasScene extends ThreeVisualizer {
    constructor(context) {
        super({ ...christmasDefinition, renderer: context.renderer, context, usePostProcess: false });
        this.animateWhilePaused = true;
        this.time = this.drift = this.sparkWait = 0;
        this.sweepAge = settings.sweepSeconds;
        this.sweepStrength = 0;
        this.flameTime = 0;
        this.levels = [0, 0, 0];
        // Snow outside: how much is falling, how wide it sways and how far the wind has carried it.
        this.snowfall = .5;
        this.swayWidth = .1;
        this.swayPhase = this.wind = 0;
        this.target = new THREE.Vector3();
    }

    build() {
        this.scene.fog = null;
        this.scene.background = new THREE.Color(0x291822);
        const lamp = (color, x, y, z, intensity) => {
            const light = new THREE.PointLight(color, intensity, 9, 1.6);
            light.position.set(x, y, z);
            this.scene.add(light);
            return light;
        };
        this.ambient = new THREE.HemisphereLight();
        this.scene.add(this.ambient);
        this.firelight = lamp(0xff932d, 0, .81, 1.35, 5);
        this.coals = lamp(0xff6a14, 0, .53, .69, 3);
        this.candlelight = lamp(0xffd284, 1.31, 3.26, 1.29, 3);
        this.leftCandles = lamp(0xffcb76, -1.31, 3.26, 1.29, 3);
        this.windowLight = lamp(0x789fff, -3.55, 3.1, .84);
        const tree = settings.tree;
        this.treeLower = lamp(0xffffff, tree.x-.19, 2.2, tree.z+2.02, 5);
        this.treeUpper = lamp(0xffffff, tree.x+.22, 3.53, tree.z+.72, 2.8);
        this.chairLight = lamp(0xffffff, -3.6, 2.9, 3.2, 3);
        this.applyVariant(this.variants[this._variantIndex]);
        // Gingerbread windows and the sideboard beneath them.
        this.hearthside = lamp(0xffb15c, 7.3, 1.2, 1.1, 1.6);
        this.hearthside.distance = 3.6;
        this.bulbs = [];
        this.candles = [];
        this.textures = [];
        const loader = new THREE.TextureLoader();
        // An optional surface (one passing onLoad) may be missing on a host:
        // the scene then keeps its fallback until onLoad says the image arrived.
        const texture = (name, data = false, onLoad) => {
            let url = null;
            if (typeof document !== 'undefined') {
                try {
                    url = this.tuning.textureUrl(name);
                } catch (error) {
                    if (!onLoad) throw error;
                }
            }
            const map = !url ? new THREE.Texture() :
                onLoad ? loader.load(url, onLoad, undefined, () => {}) : loader.load(url);
            if (!data) map.colorSpace = THREE.SRGBColorSpace;
            map.wrapS = map.wrapT = THREE.RepeatWrapping;
            map.anisotropy = 4;
            this.textures.push(map);
            return map;
        };
        this.fire = { time: { value: 0 }, bass: { value: 0 }, mid: { value: 0 }, flowTime: { value: 0 } };
        const emissive = {
            vertexShader: fireVertex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        };
        // Each flame stays its own draw: sorted on its own among the room's
        // other see-through surfaces, it falls before or after the soft
        // shadows behind it as the camera moves, and one draw for all seven
        // cannot follow that.
        const wick = new THREE.PlaneGeometry(.136,.194).translate(0,.097,0);
        this.room = buildRoom(this.scene, (x,y,z) => {
            // A beat climbs the tree, circles the wreath and runs along the mantel.
            const path = y > 4.5 ? (x+9)/18 : x > 2 || z > 1.75 ? (y-.4)/4.2 :
                y > 2.7 && x > -2 ? .5+Math.atan2(x,3.57-y)/(2*Math.PI) :
                x < -2 ? Math.max(0, (x+5)/3) : (x+2)/4;
            this.bulbs.push({ x, y, z, path });
        },
            (x,y,z) => {
                const flame = new THREE.Mesh(wick, new THREE.ShaderMaterial({
                    ...emissive, fragmentShader: candleFragment,
                    uniforms: { ...this.fire, phase: { value: x*8 } },
                }));
                flame.position.set(x,y,z);
                this.scene.add(flame);
                this.candles.push(flame);
            }, texture);
        // Textures painted in code (cane stripes, names, the mug's glaze) are released the same way.
        this.textures.push(...Object.values(this.room.drawn));
        this.updateMouse = makeMouse(this.scene,texture('fur'));
        this.train = makeTrain(this.scene, this.room);
        this.updateElf = seatElf(this.scene, this.train.caboose);
        const interval = settings.tourSeconds/shots.length;
        this.updateSurprises = makeSurprises(this.room, { window: 5*interval, globe: 10*interval });

        // Flames behind, between and licking over the logs: the layers in one
        // draw, back to front.
        const layers = [[0,.71,1.38,1.78],[.5,1.11,1.12,1.58],[1,1.335,.69,1.52]].map(([layer,z,h,w]) => {
            const plane = new THREE.PlaneGeometry(w,h).translate(0,.24+h/2,z);
            plane.setAttribute('fireLayer', new THREE.Float32BufferAttribute(
                new Array(plane.attributes.position.count).fill(layer), 1));
            return plane;
        });
        this.scene.add(new THREE.Mesh(mergeGeometries(layers), new THREE.ShaderMaterial({
            ...emissive, vertexShader: fireLayersVertex, fragmentShader: fireFragment, uniforms: { ...this.fire },
        })));
        layers.forEach(layer => layer.dispose());
        this.sparks = Array.from({ length: 24 }, () => ({ age: 2 }));
        this.snow = Array.from({ length: settings.snowCount }, () => ({
            x: Math.random()*7-7, y: Math.random()*6, z: -Math.random()*4-.2,
            speed: .38+Math.random()*.56, sway: .7+Math.random()*.6,
            // Flakes join the fall in this order as it thickens.
            rank: Math.random(),
        }));
        // The flakes in the globe: height and distance out as fractions of its radius.
        this.globeSnow = Array.from({ length: settings.globe.flakes }, () =>
            this.settleFlake({}, Math.random()*.95-.1));
        this.makeLights();
        const lens = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
            vertexShader: lensVertex, fragmentShader: lensFragment,
            transparent: true, depthTest: false, depthWrite: false,
        }));
        lens.renderOrder = 1;
        lens.frustumCulled = false;
        this.scene.add(lens);
    }

    applyVariant(variant) {
        if (!this.ambient) return;
        this.ambient.color.setHex(variant.sky);
        this.ambient.groundColor.setHex(variant.ground);
        this.ambient.intensity = variant.ambient;
        this.windowLight.intensity = variant.windowLight;
        this.chairLight.color.setHex(variant.chairLight);
        this.treeLower.color.setHex(variant.lower);
        this.treeUpper.color.setHex(variant.upper);
    }

    settleFlake(flake, y = .85) {
        flake.y = y;
        flake.ring = Math.sqrt(Math.random());
        flake.angle = Math.random()*2*Math.PI;
        flake.speed = .6+Math.random()*.8;
        return flake;
    }

    // Two layers of glows: the snow outside goes behind the frosted panes,
    // everything else (bulbs, flames, sparks, train lamps) in front of them.
    makeLights() {
        const count = this.bulbs.length + this.candles.length + 3*this.sparks.length + this.train.lamps.length +
            this.globeSnow.length;
        this.height = { value: 1 };
        const layer = (size, renderOrder) => {
            const geometry = new THREE.BufferGeometry();
            for (const name of ['position','size','tint']) {
                const width = name === 'size' ? 1 : 3;
                geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(size*width), width)
                    .setUsage(THREE.DynamicDrawUsage));
            }
            const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
                uniforms: { height: this.height }, vertexShader: glowVertex, fragmentShader: glowFragment,
                transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
            }));
            points.frustumCulled = false;
            points.renderOrder = renderOrder;
            this.scene.add(points);
            return geometry.attributes;
        };
        this.lights = layer(count, 0);
        this.snowLights = layer(this.snow.length, -.75);
    }

    sweep(path) {
        const distance = this.sweepAge/settings.sweepSeconds*1.5-.25-path;
        return this.sweepStrength*Math.max(0, 1-16*distance*distance)**2;
    }

    updateLights(mid, high) {
        const t = this.time;
        const { bulbs: palette, halo } = this.variants[this._variantIndex];
        let target = this.lights, i = 0;
        const glow = (x,y,z,diameter,color,level) => {
            const { position, tint, size } = target;
            position.setXYZ(i,x,y,z);
            size.setX(i,diameter);
            tint.setXYZ(i, (color >> 16)*level/255, ((color >> 8)&255)*level/255, (color&255)*level/255);
            i++;
        };
        for (const b of this.bulbs) {
            const blink = .5+.5*Math.sin(i*17.4+t*(1.3+i%5*.31));
            const shimmer = blink**3*(.12+high*.91);
            const energy = .42*mid+.32*high+shimmer+this.sweep(b.path);
            glow(b.x,b.y,b.z,.17+.22*energy,palette[i%palette.length],.29+.79*energy);
        }
        for (const c of this.candles) {
            c.quaternion.copy(this.camera.quaternion);
            const { x, y, z } = c.position;
            glow(x,y+.055,z+.02,halo*(.52+.48*mid),0xff9326,.28+mid*.5);
        }
        for (const lamp of this.train.lamps) {
            const { x, y, z } = lamp.position;
            glow(x,y,z,lamp.size*(1+.3*mid),lamp.color,.75+.4*mid);
        }
        for (const s of this.sparks) {
            if (s.age >= 1) continue;
            for (let j = 0; j < 3; j++) {
                const a = Math.max(0,s.age-.012*j);
                const x = s.x+.095*Math.sin(7*a+s.phase)+a*s.wind;
                glow(x, .58+a*s.rise, 1.36, .195-.04*j, 0xff8b20, 1.65*(1-a)/(j+1));
            }
        }
        const globe = settings.globe;
        for (const f of this.globeSnow) {
            const reach = globe.radius*f.ring*.86*Math.sqrt(Math.max(0, 1-f.y*f.y));
            glow(globe.x+reach*Math.cos(f.angle), globe.y+f.y*globe.radius, globe.z+reach*Math.sin(f.angle),
                -.011, 0xffffff, .85);
        }
        // Hide unused spark slots.
        while (i < target.size.count) glow(0,-2,0,0,0,0);
        target = this.snowLights;
        i = 0;
        for (const s of this.snow) {
            const y = 6-(s.y+this.drift*s.speed)%6;
            const x = ((s.x+this.wind*s.speed+7)%7+7)%7-7+this.swayWidth*Math.sin(this.swayPhase*s.sway+s.y);
            const shown = THREE.MathUtils.clamp((this.snowfall-s.rank)/.08+.5, 0, 1);
            // Negative diameter selects a soft snow disc instead of a bulb halo.
            glow(x,y,s.z,-.048-.022*high,0xc0eaff,shown*(.36+.56*high));
        }
        for (const layer of [this.lights, this.snowLights]) {
            layer.position.needsUpdate = layer.tint.needsUpdate = layer.size.needsUpdate = true;
        }
        this.height.value = this.renderer.domElement.height;
    }

    onUpdate(audio, beats, dt) {
        this.time += dt;
        for (let i = 0; i < 3; i++) {
            // The analyzer already smooths and normalizes against a rolling peak.
            // Expand contrast near that peak instead of averaging the transients away.
            const level = ((audio.getAverage(2*i)+audio.getAverage(2*i+1))*.5)**2;
            const tau = level > this.levels[i] ? settings.attackSeconds[i] : settings.releaseSeconds[i];
            this.levels[i] += (level-this.levels[i])*(1-Math.exp(-dt/tau));
        }
        const [bass, mid, high] = this.levels;
        this.sweepAge += dt;
        if (beats?.onBeat && this.sweepAge >= settings.sweepInterval) {
            this.sweepAge = 0;
            this.sweepStrength = .62+.48*Math.min(1, beats.strength || 0);
        }
        const { treeGain, candleGain } = this.variants[this._variantIndex];
        this.treeLower.intensity = treeGain*(1.6+4.4*mid+2.9*this.sweep(.28));
        this.treeUpper.intensity = treeGain*(.85+2.9*high+1.9*this.sweep(.78));
        // The snow: the treble sets how fast it falls, the overall level how
        // much of it there is, the bass how wide it sways and how hard the wind
        // carries it, the vocal range how quickly it rocks.
        const ease = tau => 1-Math.exp(-dt/tau);
        this.drift += dt*(.3+1.35*high);
        this.snowfall += (.22+.78*Math.min(1, (bass+mid+high)*.8)-this.snowfall)*ease(1.2);
        this.swayWidth += (.05+.45*bass-this.swayWidth)*ease(.5);
        this.swayPhase += dt*(.4+1.7*mid);
        this.wind += dt*(.03+.55*bass);
        const globe = settings.globe;
        const fall = globe.fall[0]+(globe.fall[1]-globe.fall[0])*high;
        const swirl = globe.swirl[0]+(globe.swirl[1]-globe.swirl[0])*high;
        for (const f of this.globeSnow) {
            f.y -= dt*fall*f.speed/globe.radius;
            f.angle += dt*swirl*f.speed*(1-.4*f.ring);
            // Settled into the drift: shaken loose again at the top.
            if (f.y < -.1) this.settleFlake(f);
        }
        this.flameTime += dt*(.57+.94*bass);
        this.fire.time.value = this.time;
        this.fire.flowTime.value = this.flameTime;
        this.fire.bass.value = bass;
        this.fire.mid.value = mid;
        const flicker = .25*Math.sin(this.time*9)+.16*Math.sin(this.time*14+.8*Math.cos(this.time*3));
        this.firelight.intensity = 1.45+6.6*bass+flicker;
        this.coals.intensity = 1.28+3.1*bass-flicker;
        this.room.char.emissiveIntensity = .35+1.6*bass+.14*flicker;
        this.room.frost.warmth.value = Math.min(1, .3+.9*bass+.05*flicker);
        this.hearthside.intensity = 1.2+.9*mid+.08*Math.sin(this.time*3.1);
        this.room.picture.glow.value = mid;
        this.train.update({
            bpm: audio.getBpm?.() ?? 0, loudness: audio.getRelativeTotal?.() ?? (bass+mid+high)/3, bass, vocal: mid,
        }, dt, this.renderer.domElement.height);
        const { warmth, age } = this.room.steam;
        warmth.value += (audio.getAverage(3)**2-warmth.value)*(1-Math.exp(-dt/settings.steamResponse));
        age.value += dt*(1.55+2.35*warmth.value);
        this.candlelight.intensity = candleGain*(1.1+3.05*mid+.13*Math.sin(this.time*4));
        this.leftCandles.intensity = candleGain*(1.1+3.05*mid+.15*Math.sin(this.time*4.7));
        this.sparkWait -= dt;
        for (const spark of this.sparks) spark.age += dt;
        if (beats?.onBeat && this.sparkWait <= 0) {
            this.sparkWait = settings.sparkInterval;
            let count = 4+Math.round(6*Math.min(1, beats.strength || 0));
            for (const spark of this.sparks) {
                if (spark.age < 1) continue;
                spark.age = 0;
                spark.x = Math.random()-.5;
                spark.rise = .74+Math.random()*.8;
                spark.phase = Math.random()*Math.PI*2;
                spark.wind = Math.random()*.4-.2;
                if (--count === 0) break;
            }
        }
        const phase = (this.time/settings.tourSeconds)%1;
        cameraPath.getPoint(phase, this.camera.position);
        gazePath.getPoint(phase, this.target);
        this.camera.lookAt(this.target);
        this.updateLights(mid, high);
        // Hold the horizontal view through ultrawide windows, so they see no more of the room's ends.
        const fov = THREE.MathUtils.clamp(66/this.camera.aspect, 28, 54);
        if (this.camera.fov !== fov) {
            this.camera.fov = fov;
            this.camera.updateProjectionMatrix();
        }
        this.updateSurprises(this.time);
        const tour = Math.floor(this.time/settings.tourSeconds);
        this.updateElf(this.room.cull(this.camera), this.camera, tour, phase*shots.length);
        this.updateMouse(beats,audio.getRelativeTotal?.() ?? 0,dt,this.camera);
    }

    onDispose() {
        this.textures?.forEach(map => map.dispose());
    }
}

// What a host may adjust through `context.tuning` (see ThreeVisualizer).
// textureUrl maps a surface name (e.g. 'brick') to the URL its WebP loads from.
// 'painting' is optional: without it the painting is drawn by a shader.
// The web app serves them from public/christmas/; a host that cannot use those
// URLs as WebGL textures (the TV's file: page) supplies data: URLs instead.
const tuning = {
    textureUrl: name => `${import.meta.env.BASE_URL}christmas/${name}.webp`,
};

export const christmasDefinition = {
    id: 'christmas-hearth', name: 'Christmas Hearth', variants: settings.variants, tuning,
    create: context => new ChristmasScene(context),
};
