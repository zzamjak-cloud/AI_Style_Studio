/**
 * 시트 분할·아틀라스 패킹 — canvas 에 의존하지 않는 순수 함수 (앱·MCP 공용).
 * → wiki/generator/post-process.md
 */
import type { RgbaImage } from '../pixelart/pixelate';

export function crop(img: RgbaImage, x: number, y: number, width: number, height: number): RgbaImage {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const srcStart = ((y + row) * img.width + x) * 4;
    out.set(img.data.subarray(srcStart, srcStart + width * 4), row * width * 4);
  }
  return { width, height, data: out };
}

/** 시트를 셀로 나눈다 (균등 분할, 나머지 픽셀은 버림) */
export function splitSheet(img: RgbaImage, cols: number, rows: number): RgbaImage[] {
  const w = Math.floor(img.width / cols);
  const h = Math.floor(img.height / rows);
  const cells: RgbaImage[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) cells.push(crop(img, c * w, r * h, w, h));
  }
  return cells;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 이보다 옅은 픽셀은 배경 제거 잔여물로 보고 여백으로 친다 */
const TRIM_ALPHA = 8;

/** 불투명 영역의 경계 상자. 전부 투명하면 null */
export function opaqueBounds(img: RgbaImage): Rect | null {
  let minX = img.width;
  let minY = img.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] < TRIM_ALPHA) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** 한 스프라이트로 보기엔 너무 큰 덩어리의 기준 (셀 크기 대비). 넘으면 이웃끼리 붙은 것으로 본다 */
const MAX_SPRITE_SPAN = 1.7;
/** 가장 큰 덩어리의 이 비율보다 작으면 몸통이 아니라 이펙트·파편으로 본다 */
const MAIN_AREA_RATIO = 0.1;

interface Blob extends Rect {
  id: number;
  area: number;
  cell: number;
}

/**
 * 투명 배경 시트를 이어진 덩어리 단위로 나눈다.
 *
 * 모델은 칸을 정확히 지키지 않아 무기·이펙트가 옆 칸으로 넘어간다. 균등 분할은 그 부분을 자르고
 * 이웃 칸에 조각을 남긴다. 여기서는 덩어리를 통째로 한 칸에 배정하고, 넘친 만큼 **모든 셀을 같은
 * 크기로** 넓힌다 — 칸 안의 상대 위치가 유지되어 애니메이션 프레임이 흔들리지 않는다.
 */
export function splitSheetBySprite(img: RgbaImage, cols: number, rows: number): RgbaImage[] {
  const cw = Math.floor(img.width / cols);
  const ch = Math.floor(img.height / rows);
  const { width, height, data } = img;
  const total = width * height;
  const cellAt = (x: number, y: number) =>
    Math.min(rows - 1, Math.floor(y / ch)) * cols + Math.min(cols - 1, Math.floor(x / cw));

  // 1. 8방향으로 이어진 덩어리 찾기
  const labels = new Int32Array(total);
  const queue = new Int32Array(total);
  const blobs: Blob[] = [];
  for (let start = 0; start < total; start++) {
    if (labels[start] !== 0 || data[start * 4 + 3] < TRIM_ALPHA) continue;
    const id = blobs.length + 1;
    labels[start] = id;
    queue[0] = start;
    let tail = 1;
    let [minX, minY, maxX, maxY, sumX, sumY] = [width, height, 0, 0, 0, 0];
    for (let head = 0; head < tail; head++) {
      const x = queue[head] % width;
      const y = (queue[head] - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sumX += x;
      sumY += y;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const n = ny * width + nx;
          if (labels[n] === 0 && data[n * 4 + 3] >= TRIM_ALPHA) {
            labels[n] = id;
            queue[tail++] = n;
          }
        }
      }
    }
    blobs.push({ id, area: tail, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, cell: cellAt(sumX / tail, sumY / tail) });
  }

  // 2. 작은 덩어리는 가장 가까운 몸통의 칸으로 (제 칸에 몸통이 없으면 그대로 둔다)
  const largest = blobs.reduce((max, b) => Math.max(max, b.area), 0);
  const mains = blobs.filter((b) => b.area >= largest * MAIN_AREA_RATIO);
  const mainCells = new Set(mains.map((b) => b.cell));
  const gap = (a: Rect, b: Rect) =>
    Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
  for (const blob of blobs) {
    if (blob.area >= largest * MAIN_AREA_RATIO || !mainCells.has(blob.cell)) continue;
    // 거리가 같으면(이펙트가 두 몸통의 상자에 모두 걸침) 원래 칸을 지킨다
    let nearest = Math.min(...mains.filter((m) => m.cell === blob.cell).map((m) => gap(blob, m)));
    for (const m of mains) {
      const d = gap(blob, m);
      if (d < nearest) {
        nearest = d;
        blob.cell = m.cell;
      }
    }
  }

  // 3. 여러 칸에 걸쳐 붙은 덩어리는 나눌 근거가 없으므로 칸 경계로 자른다
  const cellOf = (p: number): number => {
    const blob = blobs[labels[p] - 1];
    const merged = blob.w > cw * MAX_SPRITE_SPAN || blob.h > ch * MAX_SPRITE_SPAN;
    const x = p % width;
    return merged ? cellAt(x, (p - x) / width) : blob.cell;
  };

  // 4. 칸을 벗어난 최대 폭만큼 모든 셀을 넓혀 옮긴다
  let [left, top, right, bottom] = [0, 0, 0, 0];
  const owner = new Int32Array(total).fill(-1);
  for (let p = 0; p < total; p++) {
    if (labels[p] === 0) continue;
    const cell = cellOf(p);
    owner[p] = cell;
    const x = (p % width) - (cell % cols) * cw;
    const y = Math.floor(p / width) - Math.floor(cell / cols) * ch;
    left = Math.max(left, -x);
    top = Math.max(top, -y);
    right = Math.max(right, x - cw + 1);
    bottom = Math.max(bottom, y - ch + 1);
  }
  const outW = cw + left + right;
  const outH = ch + top + bottom;
  const cells = Array.from({ length: cols * rows }, () => ({
    width: outW,
    height: outH,
    data: new Uint8ClampedArray(outW * outH * 4),
  }));
  for (let p = 0; p < total; p++) {
    const cell = owner[p];
    if (cell < 0) continue;
    const x = (p % width) - (cell % cols) * cw + left;
    const y = Math.floor(p / width) - Math.floor(cell / cols) * ch + top;
    cells[cell].data.set(data.subarray(p * 4, p * 4 + 4), (y * outW + x) * 4);
  }
  return cells;
}

export interface AtlasSprite {
  name: string;
  image: RgbaImage;
}

export interface AtlasFrame {
  /** 아틀라스 안의 위치 */
  frame: Rect;
  rotated: false;
  trimmed: boolean;
  /** 원래 셀 안에서 잘라낸 위치 — 엔진이 피벗을 셀 기준으로 맞추는 데 쓴다 */
  spriteSourceSize: Rect;
  sourceSize: { w: number; h: number };
}

export interface Atlas {
  image: RgbaImage;
  /** 스프라이트 이름 → 프레임 (TexturePacker "JSON Hash" 형식) */
  frames: Record<string, AtlasFrame>;
}

/** 높이 내림차순으로 한 줄씩 채운다. 폭을 바꿔 가며 정사각형에 가깝고 가장 작은 결과를 고른다 */
function packShelves(sizes: Array<{ w: number; h: number }>, padding: number) {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].h - sizes[a].h || sizes[b].w - sizes[a].w);
  const widest = Math.max(...sizes.map((s) => s.w));
  const sumWidth = sizes.reduce((sum, s) => sum + s.w + padding, padding);

  let best: { width: number; height: number; positions: Array<{ x: number; y: number }> } | null = null;
  const steps = 32;
  for (let step = 0; step <= steps; step++) {
    const limit = Math.ceil(widest + 2 * padding + ((sumWidth - widest) * step) / steps);
    const positions: Array<{ x: number; y: number }> = new Array(sizes.length);
    let x = padding;
    let y = padding;
    let shelf = 0;
    let width = 0;
    for (const i of order) {
      const { w, h } = sizes[i];
      if (x + w + padding > limit && x > padding) {
        x = padding;
        y += shelf + padding;
        shelf = 0;
      }
      positions[i] = { x, y };
      x += w + padding;
      width = Math.max(width, x);
      shelf = Math.max(shelf, h);
    }
    const height = y + shelf + padding;
    // 넓이만 보면 한 줄로 길게 늘어선 결과가 뽑혀 텍스처 크기 상한에 걸린다 → 긴 변을 먼저 본다
    const longest = Math.max(width, height);
    const bestLongest = best ? Math.max(best.width, best.height) : Infinity;
    if (!best || longest < bestLongest || (longest === bestLongest && width * height < best.width * best.height)) {
      best = { width, height, positions };
    }
  }
  return best!;
}

/** 여백을 잘라 한 장으로 모은다. 완전히 투명한 스프라이트는 뺀다. 남는 것이 없으면 null */
export function buildAtlas(sprites: AtlasSprite[], padding: number): Atlas | null {
  const items = sprites.flatMap(({ name, image }) => {
    const bounds = opaqueBounds(image);
    return bounds ? [{ name, image, bounds }] : [];
  });
  if (items.length === 0) return null;

  const { width, height, positions } = packShelves(items.map((i) => i.bounds), padding);
  const data = new Uint8ClampedArray(width * height * 4);
  const frames: Record<string, AtlasFrame> = {};
  items.forEach(({ name, image, bounds }, i) => {
    const { x, y } = positions[i];
    const trimmed = crop(image, bounds.x, bounds.y, bounds.w, bounds.h);
    for (let row = 0; row < bounds.h; row++) {
      data.set(trimmed.data.subarray(row * bounds.w * 4, (row + 1) * bounds.w * 4), ((y + row) * width + x) * 4);
    }
    frames[name] = {
      frame: { x, y, w: bounds.w, h: bounds.h },
      rotated: false,
      trimmed: bounds.w !== image.width || bounds.h !== image.height,
      spriteSourceSize: bounds,
      sourceSize: { w: image.width, h: image.height },
    };
  });
  return { image: { width, height, data }, frames };
}

/** TexturePacker "JSON Hash" — Phaser·Pixi 가 바로 읽고, Unity·Godot 은 임포터로 읽는다 */
export function atlasToJson(atlas: Atlas, imageFileName: string): string {
  const { width, height } = atlas.image;
  return JSON.stringify(
    {
      frames: atlas.frames,
      meta: { app: 'AI Style Studio', image: imageFileName, format: 'RGBA8888', size: { w: width, h: height }, scale: '1' },
    },
    null,
    2
  );
}
