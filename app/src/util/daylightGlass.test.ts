import * as assert from "node:assert/strict";
import {test} from "node:test";
import {paintDaylightGlass} from "./daylightGlass";

const paint = (width: number, height: number, radius: number) => {
    const image = () => ({
        width,
        height,
        data: new Uint8ClampedArray(4 * width * height),
    } as ImageData);
    const map = image();
    const light = image();
    paintDaylightGlass(map, light, width, height, radius);
    const pixel = (source: ImageData, x: number, y: number) => {
        const offset = 4 * (y * width + x);
        return Array.from(source.data.subarray(offset, offset + 4));
    };
    return {
        displacement: (x: number, y: number) => pixel(map, x, y),
        light: (x: number, y: number) => pixel(light, x, y),
    };
};

test("菜单与弹窗的圆角外侧和中央平面没有位移、锐化或反光", () => {
    for (const [width, height, radius] of [[194, 104, 19], [271, 477, 19], [520, 148, 23]]) {
        const glass = paint(width, height, radius);
        for (const [x, y] of [[0, 0], [width - 1, height - 1], [12, 30], [30, 12],
            [width - 13, 35], [35, height - 13], [width >> 1, height >> 1]]) {
            assert.deepEqual(glass.displacement(x, y), [128, 128, 0, 255]);
            assert.deepEqual(glass.light(x, y), [0, 0, 0, 0]);
        }
    }
});

test("四边的切向位移方向相对，峰值在边缘带内且低于五像素", () => {
    const glass = paint(200, 100, 19);
    const offsets = [
        glass.displacement(100, 5)[0], glass.displacement(100, 94)[0],
        glass.displacement(194, 50)[1], glass.displacement(5, 50)[1],
    ].map(value => (value / 255 - .5) * 9.5);
    assert.ok(offsets.every(value => Math.abs(value) > 4 && Math.abs(value) < 5));
    assert.ok(offsets[0] * offsets[1] < 0);
    assert.ok(offsets[2] * offsets[3] < 0);
    assert.ok(glass.displacement(100, 0)[2] < glass.displacement(100, 5)[2]);
    assert.ok(glass.displacement(100, 11)[2] < glass.displacement(100, 5)[2]);
});

test("上沿迎光更亮，下沿有较深的内沿和次反光", () => {
    const glass = paint(520, 148, 23);
    assert.ok(glass.light(260, 0)[3] > glass.light(260, 147)[3]);
    assert.ok(glass.light(260, 3)[3] < glass.light(260, 144)[3]);
    assert.ok(glass.light(260, 144)[0] < glass.light(260, 142)[0]);
    assert.ok(glass.light(260, 142)[3] > 0);
});

test("合并顶栏、分屏页签和左右面板的平面没有位移或光照，调宽后四边仍对齐", () => {
    for (const [width, height] of [[1512, 42], [742, 42], [232, 966], [297, 966], [320, 966]]) {
        const glass = paint(width, height, 19);
        const x = width >> 1;
        const y = height >> 1;
        for (const [a, b] of [[x, 5], [x, height - 6], [5, y], [width - 6, y]]) {
            assert.ok(glass.displacement(a, b)[2] > 240);
            assert.ok(glass.light(a, b)[3] > 0);
        }
        for (const [a, b] of [[x, 12], [x, height - 13], [12, y], [width - 13, y], [x, y]]) {
            assert.deepEqual(glass.displacement(a, b), [128, 128, 0, 255]);
            assert.equal(glass.light(a, b)[3], 0);
        }
    }
});
