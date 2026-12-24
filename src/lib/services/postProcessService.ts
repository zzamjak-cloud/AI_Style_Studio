import { Channel, invoke } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';
import { mkdir, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';

import { getSessionImageFolder } from '../config/paths';
import { atlasToJson, buildAtlas, type AtlasSprite } from '../imageTools/spriteSheet';
import { buildPalette } from '../pixelart/palette';
import { collectColors, toDataUrl, type RgbaImage } from '../pixelart/pixelate';
import { formatExportStamp } from '../tilemap/tilemapExporter';
import { dataUrlToBytes, getDataUrlBase64 } from '../utils/imageDataUrl';

/**
 * 생성 결과 후처리 — Tauri command 경계와 파일 저장.
 * 추론·벡터화는 `src-tauri/src/bg_removal/`·`vectorize.rs`, 순수 계산은 `lib/imageTools/`.
 * → wiki/generator/post-process.md
 */

export type AiBgModelId = 'isnet-general' | 'isnet-anime' | 'birefnet-lite';

export interface AiBgStatus {
  /** 이 플랫폼에서 쓸 수 없으면 그 이유 */
  unsupportedReason: string | null;
  runtimeInstalled: boolean;
  runtimeSizeBytes: number;
  models: Array<{ id: AiBgModelId; sizeBytes: number; installed: boolean }>;
}

interface DownloadProgress {
  stage: 'runtime' | 'model';
  downloaded: number;
  total: number;
}

export function getAiBgStatus(): Promise<AiBgStatus> {
  return invoke<AiBgStatus>('ai_bg_status');
}

export function installAiBg(model: AiBgModelId, onProgress: (p: DownloadProgress) => void): Promise<void> {
  const channel = new Channel<DownloadProgress>();
  channel.onmessage = onProgress;
  return invoke('ai_bg_install', { model, onProgress: channel });
}

function requireBase64(dataUrl: string): string {
  const base64 = getDataUrlBase64(dataUrl);
  if (!base64) throw new Error('이미지 데이터를 읽을 수 없습니다.');
  return base64;
}

export async function removeBackgroundWithAi(dataUrl: string, model: AiBgModelId): Promise<string> {
  const png = await invoke<string>('ai_bg_remove', { imageBase64: requireBase64(dataUrl), model, options: {} });
  return `data:image/png;base64,${png}`;
}

export interface SvgOptions {
  /** 픽셀 격자를 그대로 따른다 (픽셀아트) */
  pixel: boolean;
  /** 최대 색 수 (null = 제한 없음) */
  maxColors: number | null;
  filterSpeckle: number;
}

export function convertToSvg(dataUrl: string, image: RgbaImage, options: SvgOptions): Promise<string> {
  const palette = options.maxColors ? buildPalette(collectColors(image), options.maxColors) : [];
  return invoke<string>('vectorize_image', {
    imageBase64: requireBase64(dataUrl),
    options: {
      pixel: options.pixel,
      palette: palette.map((color) => color.map(Math.round)),
      filterSpeckle: options.filterSpeckle,
    },
  });
}

/** 세션 폴더에 저장하고 폴더 경로를 돌려준다 */
export async function savePngToSession(sessionName: string, dataUrl: string): Promise<string> {
  const folder = await getSessionImageFolder(sessionName);
  await writeFile(await join(folder, `style-studio-${formatExportStamp()}_nobg.png`), dataUrlToBytes(dataUrl));
  return folder;
}

export async function saveSvgToSession(sessionName: string, svg: string): Promise<string> {
  const folder = await getSessionImageFolder(sessionName);
  await writeTextFile(await join(folder, `style-studio-${formatExportStamp()}.svg`), svg);
  return folder;
}

export function nameSprites(cells: RgbaImage[]): AtlasSprite[] {
  return cells.map((image, i) => ({ name: `sprite_${String(i + 1).padStart(2, '0')}`, image }));
}

async function createSheetFolder(sessionName: string, prefix: string): Promise<string> {
  const folder = await join(await getSessionImageFolder(sessionName), `${prefix}_${formatExportStamp()}`);
  await mkdir(folder, { recursive: true });
  return folder;
}

export async function saveSprites(sessionName: string, sprites: AtlasSprite[]): Promise<string> {
  const folder = await createSheetFolder(sessionName, 'sprites');
  for (const { name, image } of sprites) {
    await writeFile(await join(folder, `${name}.png`), dataUrlToBytes(toDataUrl(image)));
  }
  return folder;
}

export async function saveAtlas(sessionName: string, sprites: AtlasSprite[], padding: number): Promise<string> {
  const atlas = buildAtlas(sprites, padding);
  if (!atlas) throw new Error('이미지가 모두 투명해서 아틀라스를 만들 수 없습니다.');
  const folder = await createSheetFolder(sessionName, 'atlas');
  await writeFile(await join(folder, 'atlas.png'), dataUrlToBytes(toDataUrl(atlas.image)));
  await writeTextFile(await join(folder, 'atlas.json'), atlasToJson(atlas, 'atlas.png'));
  return folder;
}
