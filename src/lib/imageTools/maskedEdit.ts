import type { RgbaImage } from '../pixelart/pixelate';

/**
 * 마스크 부분 편집의 순수 계산 → wiki/chat/annotation.md
 *
 * 모델은 마스크를 참고만 하고 정확히 지키지 않는다(OpenAI 문서: "entirely prompt-based").
 * 영역 밖 보존은 `blendInsideMask` 가 결과를 원본 위에 합성해서 보장한다.
 */

/** OpenAI 가 받는 사용자 지정 크기의 한계 (createEdit `size`) */
const SIZE_MULTIPLE = 16;
const MIN_PIXELS = 655_360;
/** API 상한이 아니라 비용 상한 — 표준 크기 1536x1024 와 같은 픽셀 수로 묶는다 */
const MAX_PIXELS = 1536 * 1024;
const MAX_RATIO = 3;

/** 원본 비율을 지키면서 편집 요청에 쓸 수 있는 크기. 비율이 3:1을 넘으면 null */
export function editRequestSize(width: number, height: number): { width: number; height: number } | null {
  if (Math.max(width / height, height / width) > MAX_RATIO) return null;
  const pixels = width * height;
  const scale = Math.sqrt(Math.min(MAX_PIXELS, Math.max(MIN_PIXELS, pixels)) / pixels);
  // 줄일 때는 내림, 키울 때는 올림해야 배수로 맞춘 뒤에도 픽셀 수 한계를 넘지 않는다
  const round = scale > 1 ? Math.ceil : Math.floor;
  const fit = (v: number) => Math.max(SIZE_MULTIPLE, round((v * scale) / SIZE_MULTIPLE - (scale > 1 ? 1e-9 : -1e-9)) * SIZE_MULTIPLE);
  const size = { width: fit(width), height: fit(height) };
  if (size.width * size.height < MIN_PIXELS) {
    size.width += SIZE_MULTIPLE;
    size.height += SIZE_MULTIPLE;
  }
  // 배수로 맞추다가 3:1을 살짝 넘을 수 있다
  size.width = Math.min(size.width, size.height * MAX_RATIO);
  size.height = Math.min(size.height, size.width * MAX_RATIO);
  return size;
}

/** 후보('W:H') 중 이미지 비율에 가장 가까운 것 */
export function closestAspectRatio<T extends string>(width: number, height: number, candidates: readonly T[]): T {
  const target = Math.log(width / height);
  const distance = (ratio: T) => {
    const [w, h] = ratio.split(':').map(Number);
    return Math.abs(Math.log(w / h) - target);
  };
  return candidates.reduce((best, c) => (distance(c) < distance(best) ? c : best));
}

/** 비율이 다르면 결과를 원본에 겹쳐도 위치가 맞지 않는다 */
export function hasSameAspect(a: { width: number; height: number }, b: { width: number; height: number }): boolean {
  return Math.abs(a.width / a.height / (b.width / b.height) - 1) < 0.02;
}

/** 흑백 마스크(흰색=편집)에 편집할 픽셀이 있는가 */
export function hasEditArea(mask: RgbaImage): boolean {
  for (let i = 0; i < mask.data.length; i += 4) if (mask.data[i] > 127) return true;
  return false;
}

/** 흑백 마스크 → OpenAI 마스크 (투명=편집, 불투명=보존) */
export function toAlphaMask(mask: RgbaImage): RgbaImage {
  const data = new Uint8ClampedArray(mask.data.length);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = mask.data[i] > 127 ? 0 : 255;
  return { width: mask.width, height: mask.height, data };
}

/** 가로·세로로 반경 r 상자 합을 구한다 */
function boxPass(src: Float32Array, width: number, height: number, r: number, map: (sum: number) => number): Float32Array {
  const run = (input: Float32Array, lines: number, length: number, lineStep: number, step: number) => {
    const out = new Float32Array(input.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => l * lineStep + Math.min(length - 1, Math.max(0, i)) * step;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += input[at(i)];
      for (let i = 0; i < length; i++) {
        out[at(i)] = map(sum);
        sum += input[at(i + r + 1)] - input[at(i - r)];
      }
    }
    return out;
  };
  return run(run(src, height, width, width, 1), width, height, 1, width);
}

/**
 * 마스크 안쪽만 `edited` 로 바꾼다. 세 이미지는 크기가 같아야 한다.
 * `feather` 는 경계 바깥으로 섞는 폭의 절반(px) — 마스크에서 2*feather 를 넘어선 픽셀은 원본과 똑같다.
 */
export function blendInsideMask(original: RgbaImage, edited: RgbaImage, mask: RgbaImage, feather: number): RgbaImage {
  const { width, height } = original;
  let weight: Float32Array = new Float32Array(width * height);
  for (let i = 0; i < weight.length; i++) weight[i] = mask.data[i * 4] > 127 ? 1 : 0;
  if (feather > 0) {
    // 먼저 넓힌 뒤 흐려야 마스크 안쪽이 100% 편집 결과로 남는다
    weight = boxPass(weight, width, height, feather, (sum) => (sum > 0.5 ? 1 : 0));
    weight = boxPass(weight, width, height, feather, (sum) => sum / (feather * 2 + 1));
  }

  const data = new Uint8ClampedArray(original.data);
  for (let p = 0; p < weight.length; p++) {
    const w = Math.min(1, weight[p]);
    if (w < 0.002) continue;
    const i = p * 4;
    const from = original.data[i + 3] * (1 - w);
    const to = edited.data[i + 3] * w;
    const alpha = from + to;
    if (alpha > 0) {
      for (let c = 0; c < 3; c++) data[i + c] = (original.data[i + c] * from + edited.data[i + c] * to) / alpha;
    }
    data[i + 3] = alpha;
  }
  return { width, height, data };
}

/** 한 획이 영역을 둘러싸는가 — 그렇다면 안쪽까지 편집 영역으로 채운다 */
export function isClosedLoop(points: number[], strokeWidth: number): boolean {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 2) {
    minX = Math.min(minX, points[i]);
    maxX = Math.max(maxX, points[i]);
    minY = Math.min(minY, points[i + 1]);
    maxY = Math.max(maxY, points[i + 1]);
  }
  const diagonal = Math.hypot(maxX - minX, maxY - minY);
  const gap = Math.hypot(points[0] - points[points.length - 2], points[1] - points[points.length - 1]);
  return diagonal > strokeWidth * 2 && gap <= Math.max(strokeWidth, diagonal * 0.2);
}
