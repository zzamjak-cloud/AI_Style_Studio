/**
 * 후처리 순수 함수(배경 제거·시트 분할·아틀라스) 테스트 — `bun test mcp/test`
 */
import { describe, expect, test } from 'bun:test';

import { estimateBackgroundColor, removeColorBackground } from '../../src/lib/imageTools/colorKey';
import { atlasToJson, buildAtlas, crop, opaqueBounds, splitSheet, splitSheetBySprite } from '../../src/lib/imageTools/spriteSheet';
import type { RgbaImage } from '../src/imageio';

type Px = [number, number, number, number];

function paint(width: number, height: number, at: (x: number, y: number) => Px): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { width, height, data };
}
const pixel = (img: RgbaImage, x: number, y: number) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

const CREAM: Px = [250, 244, 230, 255];
const RED: Px = [200, 30, 30, 255];
const options = { tolerance: 8, hardEdge: false, removeEnclosed: false };

describe('단색 배경 제거', () => {
  // 크림색 배경 위 빨간 고리 — 가운데 구멍도 배경색
  const ring = paint(60, 60, (x, y) => {
    const d = Math.hypot(x - 29.5, y - 29.5);
    return d < 20 && d > 8 ? RED : CREAM;
  });

  test('흰색이 아닌 배경색도 테두리에서 찾아낸다', () => {
    expect(estimateBackgroundColor(ring)).toEqual([250, 244, 230]);
    const out = removeColorBackground(ring, options);
    expect(pixel(out, 0, 0)[3]).toBe(0);
    expect(pixel(out, 15, 30)).toEqual(RED);
  });

  test('닫힌 구멍은 옵션을 켰을 때만 뚫는다', () => {
    expect(pixel(removeColorBackground(ring, options), 30, 30)[3]).toBe(255);
    expect(pixel(removeColorBackground(ring, { ...options, removeEnclosed: true }), 30, 30)[3]).toBe(0);
  });

  test('섞인 경계 픽셀은 원래 색과 알파로 되돌린다', () => {
    const mix = CREAM.map((c, i) => Math.round((c + RED[i]) / 2)) as Px;
    const img = paint(20, 9, (x) => (x < 8 ? CREAM : x === 8 ? mix : RED));
    // 오른쪽 변이 빨강이라 테두리 다수색이 바뀌지 않게 확인
    expect(estimateBackgroundColor(paint(20, 9, (x, y) => (x > 0 && y > 0 && x < 19 && y < 8 ? pixel(img, x, y) as Px : CREAM)))).toEqual([250, 244, 230]);
    const framed = paint(24, 13, (x, y) => (x >= 2 && x < 22 && y >= 2 && y < 11 ? pixel(img, x - 2, y - 2) as Px : CREAM));
    const [r, g, b, a] = pixel(removeColorBackground(framed, options), 10, 6);
    expect(Math.abs(a - 128)).toBeLessThan(6);
    expect(Math.abs(r - 200)).toBeLessThan(6);
    expect(Math.abs(g - 30)).toBeLessThan(6);
    expect(Math.abs(b - 30)).toBeLessThan(6);
    // 하드 엣지는 반투명을 만들지 않는다
    const hard = removeColorBackground(framed, { ...options, hardEdge: true });
    for (let i = 3; i < hard.data.length; i += 4) expect([0, 255]).toContain(hard.data[i]);
  });
});

describe('시트 분할·아틀라스', () => {
  const CLEAR: Px = [0, 0, 0, 0];
  // 3x2 시트(셀 40x40), 마지막 셀은 비어 있다. 셀마다 크기가 다른 사각형.
  const sheet = paint(120, 80, (x, y) => {
    const c = Math.floor(x / 40);
    const r = Math.floor(y / 40);
    const n = r * 3 + c;
    if (n === 5) return CLEAR;
    const size = 8 + n * 5;
    return x % 40 >= 5 && x % 40 < 5 + size && y % 40 >= 3 && y % 40 < 3 + size ? [n * 40 + 10, 100, 50, 255] : CLEAR;
  });
  const cells = splitSheet(sheet, 3, 2);

  test('행 우선 순서로 균등 분할한다', () => {
    expect(cells.length).toBe(6);
    expect(cells.every((c) => c.width === 40 && c.height === 40)).toBe(true);
    expect(pixel(cells[3], 6, 6)[0]).toBe(130);
    expect(opaqueBounds(cells[5])).toBeNull();
  });

  test('프레임이 겹치지 않고, 되돌려 놓으면 원본 셀과 같다', () => {
    const atlas = buildAtlas(cells.map((image, i) => ({ name: `s${i}`, image })), 2)!;
    const frames = Object.entries(atlas.frames);
    expect(frames.map(([n]) => n)).toEqual(['s0', 's1', 's2', 's3', 's4']);
    for (const [name, f] of frames) {
      const original = cells[Number(name.slice(1))];
      const s = f.spriteSourceSize;
      expect(crop(atlas.image, f.frame.x, f.frame.y, f.frame.w, f.frame.h).data).toEqual(crop(original, s.x, s.y, s.w, s.h).data);
      expect(f.frame.x + f.frame.w).toBeLessThanOrEqual(atlas.image.width - 2);
      expect(f.frame.y + f.frame.h).toBeLessThanOrEqual(atlas.image.height - 2);
      for (const [other, o] of frames) {
        if (other === name) continue;
        const apart =
          f.frame.x + f.frame.w + 2 <= o.frame.x || o.frame.x + o.frame.w + 2 <= f.frame.x ||
          f.frame.y + f.frame.h + 2 <= o.frame.y || o.frame.y + o.frame.h + 2 <= f.frame.y;
        expect(apart).toBe(true);
      }
    }
    expect(atlas.image.width * atlas.image.height).toBeLessThan(120 * 80);
    expect(JSON.parse(atlasToJson(atlas, 'a.png')).meta.size).toEqual({ w: atlas.image.width, h: atlas.image.height });
  });

  test('칸을 넘은 스프라이트를 자르지 않고 셀 크기를 통일한다', () => {
    // 2x1 시트(셀 40x40): 왼쪽 몸통이 오른쪽 칸으로 6px 넘어가고, 파편은 경계 너머에 떨어져 있다
    const body: Px = [200, 0, 0, 255];
    const other: Px = [0, 0, 200, 255];
    const img = paint(80, 40, (x, y) => {
      if (x >= 10 && x < 46 && y >= 10 && y < 30) return body;
      if (x >= 48 && x < 50 && y >= 20 && y < 22) return body;
      if (x >= 60 && x < 76 && y >= 10 && y < 30) return other;
      return CLEAR;
    });
    const count = (c: RgbaImage, i: number) => c.data.filter((v, k) => k % 4 === i && v === 200).length;
    const [a, b] = splitSheetBySprite(img, 2, 1);
    expect([a.width, a.height]).toEqual([b.width, b.height]);
    expect([count(a, 0), count(a, 2)]).toEqual([36 * 20 + 4, 0]);
    expect([count(b, 0), count(b, 2)]).toEqual([0, 16 * 20]);
    // 칸 안의 상대 위치가 유지된다
    expect(opaqueBounds(a)!.x).toBe(10);
    expect(opaqueBounds(b)!.x).toBe(20);
  });

  test('이웃과 붙어 버린 덩어리는 칸 경계로 자른다', () => {
    const [a, b] = splitSheetBySprite(paint(80, 40, (_, y) => (y > 5 && y < 30 ? RED : CLEAR)), 2, 1);
    expect([a.width, b.width]).toEqual([40, 40]);
    expect(opaqueBounds(a)!.w).toBe(40);
  });

  test('전부 투명하면 null', () => {
    expect(buildAtlas([{ name: 'x', image: cells[5] }], 2)).toBeNull();
  });
});
