import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CHRISTMAS } from '../../scripts/config.js';
import { makeSnowman, makeSurprises, seatElf } from '../../scripts/scenes/ChristmasVisitors.js';

it('rolls once per cameo per tour and returns the snowman to rest even after a time jump', () => {
    const sleigh = new THREE.Object3D(), snowman = makeSnowman();
    const update = makeSurprises({ sleigh, snowman }, { window: 45, globe: 91 });
    const random = vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(.99);
    try {
        update(44);
        const x = sleigh.position.x;
        update(46);
        expect(sleigh.visible).toBe(true);
        expect(sleigh.position.x).toBeGreaterThan(x);
        update(91);
        expect(sleigh.visible).toBe(false);
        expect(snowman.rotation.z).not.toBe(0);
        expect(random).toHaveBeenCalledTimes(2);
        update(CHRISTMAS.tourSeconds+45);
        expect(sleigh.visible).toBe(false);
        expect(snowman.rotation.z).toBe(0);
        update(CHRISTMAS.tourSeconds+91);
        expect(snowman.rotation.z).toBe(0);
    } finally {
        random.mockRestore();
    }
});

it('stays hidden on skipped tours and only boards or leaves the moving train off camera', () => {
    const scene = new THREE.Scene(), car = new THREE.Group();
    scene.add(car);
    const rolls = [.99, 0,.9,.99];
    const update = seatElf(scene, car, () => rolls.shift());
    const elf = scene.getObjectByName('christmas-elf');
    const camera = new THREE.OrthographicCamera(-1,1,4,-4,.1,20);
    function frame(x, tour, shot) {
        camera.position.set(x,0,8);
        camera.updateMatrixWorld();
        update(new THREE.Frustum().setFromProjectionMatrix(
            new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),camera,tour,shot);
    }
    frame(5,0,6);
    expect(elf.visible).toBe(false);
    frame(0,1,6);
    expect(elf.visible).toBe(false);
    car.position.x = 2;
    frame(0,1,7);
    expect(elf.visible).toBe(true);
    expect(elf.parent).toBe(car);
    const at = elf.getWorldPosition(new THREE.Vector3());
    car.position.x++;
    expect(elf.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(at.x+1);
    frame(0,1,10);
    frame(3,1,12);
    expect(elf.visible).toBe(true);
    frame(0,1,13);
    expect(elf.visible).toBe(false);
});

it('turns the head and eyes together only on a tracking visit', () => {
    for (const tracking of [true,false]) {
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60,1,.1,20);
        const rolls = [0,0,tracking ? 0 : .99];
        const update = seatElf(scene, new THREE.Group(), () => rolls.shift());
        const elf = scene.getObjectByName('christmas-elf');
        const [head] = elf.children, [eyes] = head.children;
        function frame(x, shot) {
            camera.position.set(x,1.3,6);
            camera.lookAt(shot === 5 ? elf.position.x : x,1,3);
            camera.updateMatrixWorld();
            update(new THREE.Frustum().setFromProjectionMatrix(
                new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),camera,0,shot);
        }
        frame(4,3);
        for (const side of [-1,1]) {
            frame(-3+side*1.1,5);
            expect(elf.visible).toBe(true);
            expect(Math.sign(head.rotation.y)).toBe(tracking ? side : 0);
            expect(Math.sign(eyes.position.x)).toBe(tracking ? side : 0);
        }
    }
});
