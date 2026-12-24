/**
 * 단색 배경 제거 — canvas 에 의존하지 않는 순수 함수.
 *
 * AI 마스크는 1024² 로 추론해 경계가 픽셀 단위로 정확하지 않다. 생성 프롬프트가 순백 배경을
 * 요구하는 캐릭터·아이콘·로고·픽셀아트는 이 방식이 더 정확하다. 배경색은 흰색으로 고정하지 않고
 * 테두리에서 추정한다(모델이 크림색·회색 배경을 그리는 경우가 있다).
 * → wiki/generator/post-process.md
 */
import type { RgbaImage } from '../pixelart/pixelate';

export interface ColorKeyOptions {
  /** 배경색과의 허용 거리 (0-100). JPEG 잡음 때문에 0 은 거의 쓸 수 없다 */
  tolerance: number;
  /** 경계를 반투명 없이 자른다 (픽셀아트) */
  hardEdge: boolean;
  /** 피사체에 둘러싸인 배경색 구멍(손잡이·고리 안쪽)도 제거한다. 눈 흰자처럼 남겨야 할 곳까지 지울 수 있다 */
  removeEnclosed: boolean;
}

type Rgb = [number, number, number];

/** RGB 공간의 최대 거리 sqrt(255² × 3) */
const MAX_DISTANCE = 441.67;
/** 안티에일리어싱으로 배경색이 섞이는 경계 폭 (px) */
const EDGE_WIDTH = 2;
/** 이보다 작은 닫힌 영역은 하이라이트·잡음으로 보고 남긴다 (전체 픽셀 대비) */
const MIN_ENCLOSED_RATIO = 0.0002;

/** 테두리 픽셀에서 가장 흔한 색. 피사체가 테두리에 걸쳐 있어도 다수색이면 배경으로 본다 */
export function estimateBackgroundColor(img: RgbaImage): Rgb {
  const { width, height, data } = img;
  const bins = new Map<number, { count: number; sum: Rgb }>();
  const visit = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    if (data[i + 3] === 0) return;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const bin = bins.get(key) ?? { count: 0, sum: [0, 0, 0] as Rgb };
    bin.count++;
    for (let c = 0; c < 3; c++) bin.sum[c] += data[i + c];
    bins.set(key, bin);
  };
  for (let x = 0; x < width; x++) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(0, y);
    visit(width - 1, y);
  }
  let best: { count: number; sum: Rgb } | null = null;
  for (const bin of bins.values()) if (!best || bin.count > best.count) best = bin;
  if (!best) return [255, 255, 255];
  const { count, sum } = best;
  return [Math.round(sum[0] / count), Math.round(sum[1] / count), Math.round(sum[2] / count)];
}

/** 배경색 영역을 투명하게 만든 새 이미지를 돌려준다 */
export function removeColorBackground(img: RgbaImage, options: ColorKeyOptions): RgbaImage {
  const { width, height, data: src } = img;
  const total = width * height;
  const bg = estimateBackgroundColor(img);
  const limit = (options.tolerance / 100) * MAX_DISTANCE;
  const limitSq = limit * limit;

  const matches = (p: number) => {
    const i = p * 4;
    if (src[i + 3] === 0) return true;
    const dr = src[i] - bg[0];
    const dg = src[i + 1] - bg[1];
    const db = src[i + 2] - bg[2];
    return dr * dr + dg * dg + db * db <= limitSq;
  };

  /** 0 = 미방문, 1 = 배경, 2 = 남겨 둘 닫힌 영역 */
  const mark = new Uint8Array(total);
  const queue = new Int32Array(total);

  /** 큐의 [0, tail) 에서 시작해 이어진 배경색 영역을 채우고 픽셀 수를 돌려준다 */
  const flood = (tail: number, value: number): number => {
    for (let head = 0; head < tail; head++) {
      const p = queue[head];
      const x = p % width;
      const push = (n: number) => {
        if (mark[n] === 0 && matches(n)) {
          mark[n] = value;
          queue[tail++] = n;
        }
      };
      if (x > 0) push(p - 1);
      if (x < width - 1) push(p + 1);
      if (p >= width) push(p - width);
      if (p < total - width) push(p + width);
    }
    return tail;
  };

  let seeds = 0;
  const seed = (p: number) => {
    if (mark[p] === 0 && matches(p)) {
      mark[p] = 1;
      queue[seeds++] = p;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed(total - width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  flood(seeds, 1);

  if (options.removeEnclosed) {
    const minArea = Math.max(4, total * MIN_ENCLOSED_RATIO);
    for (let p = 0; p < total; p++) {
      if (mark[p] !== 0 || !matches(p)) continue;
      mark[p] = 2;
      queue[0] = p;
      const area = flood(1, 2);
      if (area >= minArea) for (let i = 0; i < area; i++) mark[queue[i]] = 1;
    }
  }

  const data = new Uint8ClampedArray(src);
  for (let p = 0; p < total; p++) if (mark[p] === 1) data.fill(0, p * 4, p * 4 + 4);
  if (!options.hardEdge) softenEdges(img, data, mark, bg);
  return { width, height, data };
}

/**
 * 배경에 닿은 경계 픽셀에서 섞인 배경색을 분리한다.
 * 관측색 = α·전경 + (1-α)·배경 이므로, 안쪽 이웃의 색을 전경으로 보고 α 를 역산한다.
 */
function softenEdges(img: RgbaImage, out: Uint8ClampedArray, mark: Uint8Array, bg: Rgb): void {
  const { width, height, data: src } = img;
  const R = EDGE_WIDTH;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (mark[p] === 1) continue;

      let nearBackground = false;
      let fgDistance = -1;
      let fg = 0;
      for (let ny = Math.max(0, y - R); ny <= Math.min(height - 1, y + R); ny++) {
        for (let nx = Math.max(0, x - R); nx <= Math.min(width - 1, x + R); nx++) {
          const n = ny * width + nx;
          if (mark[n] === 1) {
            nearBackground = true;
            continue;
          }
          const i = n * 4;
          const d = (src[i] - bg[0]) ** 2 + (src[i + 1] - bg[1]) ** 2 + (src[i + 2] - bg[2]) ** 2;
          if (d > fgDistance) {
            fgDistance = d;
            fg = i;
          }
        }
      }
      if (!nearBackground || fgDistance <= 0) continue;

      const i = p * 4;
      let dot = 0;
      for (let c = 0; c < 3; c++) dot += (src[i + c] - bg[c]) * (src[fg + c] - bg[c]);
      const alpha = Math.min(1, Math.max(0, dot / fgDistance));
      if (alpha >= 0.98) continue;
      if (alpha <= 0.02) {
        out.fill(0, i, i + 4);
        continue;
      }
      for (let c = 0; c < 3; c++) out[i + c] = (src[i + c] - (1 - alpha) * bg[c]) / alpha;
      out[i + 3] = src[i + 3] * alpha;
    }
  }
}
