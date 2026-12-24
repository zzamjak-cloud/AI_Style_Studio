import { describe, expect, test } from 'bun:test';
import { buildEditTree, collectEditTreeIds } from '../../src/lib/editTree';
import { blendInsideMask, closestAspectRatio, editRequestSize, isClosedLoop, toAlphaMask } from '../../src/lib/imageTools/maskedEdit';
import type { RgbaImage } from '../../src/lib/pixelart/pixelate';
import type { GenerationHistoryEntry } from '../../src/types/session';

const fill = (w: number, h: number, at: (x: number, y: number) => number[]): RgbaImage => ({
  width: w, height: h, data: new Uint8ClampedArray(Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w))).flat()),
});
const entry = (id: string, parentId?: string) => ({ id, parentId }) as GenerationHistoryEntry;

describe('마스크 편집', () => {
  test('요청 크기는 어떤 원본이든 API 한계를 지킨다', () => {
    expect(editRequestSize(1024, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(editRequestSize(1536, 1024)).toEqual({ width: 1536, height: 1024 });
    expect(editRequestSize(3100, 1000)).toBeNull();
    for (let w = 40; w < 4200; w += 37) for (let h = 40; h < 4200; h += 41) {
      const s = editRequestSize(w, h);
      if (!s) continue;
      const ok = s.width % 16 === 0 && s.height % 16 === 0 && s.width <= 3840 && s.height <= 3840
        && s.width * s.height >= 655_360 && s.width * s.height <= 1536 * 1024 * 1.05
        && Math.max(s.width / s.height, s.height / s.width) <= 3;
      if (!ok) throw new Error(`${w}x${h} → ${s.width}x${s.height}`);
    }
  });

  test('마스크 안은 편집 결과, 페더 밖은 원본과 바이트까지 같다', () => {
    const original = fill(60, 60, (x, y) => [x, y, 7, x < 30 ? 255 : 90]);
    const edited = fill(60, 60, () => [250, 0, 0, 255]);
    const inside = (x: number, y: number) => x >= 20 && x < 40 && y >= 20 && y < 40;
    const mask = fill(60, 60, (x, y) => (inside(x, y) ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    for (const feather of [0, 3]) {
      const out = blendInsideMask(original, edited, mask, feather);
      for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) {
        const px = [...out.data.subarray((y * 60 + x) * 4, (y * 60 + x) * 4 + 4)];
        const gap = Math.max(20 - x, x - 39, 20 - y, y - 39);
        if (gap <= 0) expect(px).toEqual([250, 0, 0, 255]);
        else if (gap > feather * 2) expect(px).toEqual([...original.data.subarray((y * 60 + x) * 4, (y * 60 + x) * 4 + 4)]);
      }
    }
    expect(toAlphaMask(mask).data[(30 * 60 + 30) * 4 + 3]).toBe(0);
    expect(toAlphaMask(mask).data[3]).toBe(255);
  });

  test('비율 선택과 닫힌 획 판정', () => {
    expect(closestAspectRatio(1376, 768, ['1:1', '4:3', '16:9', '9:16'])).toBe('16:9');
    const circle = Array.from({ length: 40 }, (_, i) => [Math.cos(i / 6.5) * 100, Math.sin(i / 6.5) * 100]).flat();
    expect(isClosedLoop(circle, 8)).toBe(true);
    expect(isClosedLoop([0, 0, 50, 0, 100, 0], 8)).toBe(false);
    expect(isClosedLoop([0, 0, 0.01, 0], 8)).toBe(false);
  });
});

test('편집 이력 트리 — 분기와 끊긴 부모', () => {
  const history = [entry('a'), entry('b', 'a'), entry('c', 'b'), entry('d', 'a'), entry('x'), entry('y', 'gone')];
  const tree = buildEditTree(history, 'c')!;
  expect(tree.entry.id).toBe('a');
  expect(tree.children.map((c) => c.entry.id)).toEqual(['b', 'd']);
  expect(tree.children[0].children[0].entry.id).toBe('c');
  expect(buildEditTree(history, 'x')).toBeNull();
  expect(buildEditTree(history, 'y')).toBeNull();
  expect([...collectEditTreeIds(history)].sort()).toEqual(['a', 'b', 'c', 'd']);
});
