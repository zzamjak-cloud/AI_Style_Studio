import { closestAspectRatio, blendInsideMask, editRequestSize, hasEditArea, hasSameAspect, toAlphaMask } from '../imageTools/maskedEdit';
import { getAnnotationMode, getImageModelDefinition, type AspectRatioOption, type ImageGenerationModel } from '../../hooks/api/imageModels';
import { usesOpenAIDirect } from '../api/openrouter';
import { logger } from '../logger';
import { toDataUrl, type RgbaImage } from '../pixelart/pixelate';
import { serializeColorInstructions, type AnnotationResult } from '../../types/annotation';

/**
 * 부분 편집 요청 조립과 결과 합성 — 채팅과 생성 화면이 함께 쓴다. → wiki/chat/annotation.md
 */
export interface PartialEditRequest {
  prompt: string;
  references: string[];
  /** OpenAI 직접 API 전용 마스크 (투명=편집). `references[0]` 과 크기가 같다 */
  mask?: string;
  /** OpenAI 직접 API 전용 'WxH' */
  size?: string;
  aspectRatio: AspectRatioOption;
  /** 원본에 투명한 곳이 있는가 — 결과도 투명 배경으로 받아야 한다 */
  hasTransparency: boolean;
  /** 모델 결과를 받아 칠한 영역 밖을 원본으로 되돌린다 */
  finish: (editedDataUrl: string) => Promise<string>;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('편집할 이미지를 읽지 못했습니다.'));
    image.src = src;
  });
}

function rasterize(image: HTMLImageElement, width: number, height: number): RgbaImage {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 컨텍스트 생성 실패');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}

function buildPrompt(result: AnnotationResult, mode: 'whole' | 'mask' | 'composite' | 'coordinates'): string {
  const colorSection = serializeColorInstructions(result.colorInstructions, result.usedColors, result.colorRegions);
  const intent = [result.globalInstructions.trim(), colorSection].filter(Boolean).join('\n\n');
  const intentOrDefault = intent || '지정 영역을 자연스럽게 편집해주세요.';

  if (mode === 'whole') {
    return [
      '[이미지 수정]',
      '첨부 이미지를 베이스로 아래 지시만 반영하세요. 지시하지 않은 요소의 형태·색상·구도는 그대로 유지하세요.',
      '',
      intentOrDefault,
    ].join('\n');
  }
  if (mode === 'mask') {
    return [
      '[부분 편집 — 마스크 영역만 편집]',
      '첨부 이미지가 편집 대상 원본이며, 마스크로 지정한 영역만 아래 지시대로 편집하세요. 경계가 주변과 자연스럽게 이어져야 합니다.',
      '',
      intentOrDefault,
      '',
      '⚠️ 좌표는 첨부 이미지의 좌상단을 (0%, 0%), 우하단을 (100%, 100%)로 한 비율입니다.',
    ].join('\n');
  }
  if (mode === 'composite') {
    return [
      '[부분 편집 — 표시된 영역만 편집]',
      '첨부 이미지 중 **색상 마커/라인이 그려진 이미지**는 편집 위치를 표시한 작업 지시서입니다. 그 마커는 편집할 영역을 가리키는 표시일 뿐 그림의 일부가 아닙니다.',
      '**마커가 없는 같은 구도의 이미지**가 편집 대상 원본입니다. 이 원본을 베이스로 삼으세요.',
      '',
      intentOrDefault,
      '',
      '⚠️ 마커로 표시된 영역만 편집하고, 표시되지 않은 영역은 원본의 형태·색상·디테일·구도를 픽셀 단위로 그대로 유지하세요.',
      '⚠️ 결과 이미지에 색상 마커/라인/박스를 절대 그리지 마세요. 마커는 위치 지시일 뿐이며 편집된 자연스러운 결과만 보여야 합니다.',
    ].join('\n');
  }
  // coordinates — 합성본 미첨부. 나노바나나는 마커를 보여 주면 그대로 따라 그린다
  return [
    '[부분 편집 — 첨부 이미지의 지정 영역만 편집]',
    '첨부 이미지는 편집 시작점(베이스)입니다. 아래 좌표(가로/세로 % 범위)로 지정된 영역만 지시대로 편집하고, 나머지 영역은 원본의 형태/색상/디테일을 가능한 한 그대로 유지하세요.',
    '',
    intentOrDefault,
    '',
    '⚠️ 좌표는 첨부 이미지의 좌상단을 (0%, 0%), 우하단을 (100%, 100%)로 한 정규화 비율입니다.',
    '⚠️ 결과 이미지에는 편집된 자연스러운 결과만 보여야 하며, 색상 마커/라인/박스 등 어노테이션 흔적은 절대 포함되어서는 안 됩니다 (마커는 모델에 전달되지 않았습니다).',
  ].join('\n');
}

export async function buildPartialEdit(
  result: AnnotationResult,
  imageModel: ImageGenerationModel,
  options: { hardEdge: boolean }
): Promise<PartialEditRequest> {
  const original = await loadImageElement(result.fullImage);
  const { naturalWidth: width, naturalHeight: height } = original;
  const maskImage = result.usedColors.length > 0 ? await loadImageElement(result.maskPng) : null;
  if (maskImage && !hasEditArea(rasterize(maskImage, maskImage.naturalWidth, maskImage.naturalHeight))) {
    throw new Error('칠한 영역이 모두 지워졌습니다. 편집할 곳을 다시 칠해주세요.');
  }

  const { data } = rasterize(original, width, height);
  let hasTransparency = false;
  for (let i = 3; i < data.length && !hasTransparency; i += 4) hasTransparency = data[i] < 128;

  const directSize = usesOpenAIDirect(imageModel) ? editRequestSize(width, height) : null;
  const useMask = maskImage !== null && directSize !== null;
  const mode = !maskImage ? 'whole' : useMask ? 'mask' : getAnnotationMode(imageModel);

  return {
    prompt: buildPrompt(result, mode),
    references: useMask
      ? [toDataUrl(rasterize(original, directSize.width, directSize.height))]
      : mode === 'composite'
        ? [result.compositePng, result.originalImage]
        : [result.originalImage],
    mask: useMask ? toDataUrl(toAlphaMask(rasterize(maskImage, directSize.width, directSize.height))) : undefined,
    size: directSize ? `${directSize.width}x${directSize.height}` : undefined,
    aspectRatio: closestAspectRatio(width, height, getImageModelDefinition(imageModel).supports.aspectRatios),
    hasTransparency,
    finish: async (editedDataUrl) => {
      if (!maskImage || !result.keepOutside) return editedDataUrl;
      const edited = await loadImageElement(editedDataUrl);
      // 직접 API 에는 원본을 directSize 로 맞춰 보냈으므로 그 비율과 비교한다
      if (!hasSameAspect(directSize ?? { width, height }, { width: edited.naturalWidth, height: edited.naturalHeight })) {
        logger.warn('⚠️ 결과 비율이 원본과 달라 영역 밖 보존 합성을 건너뜁니다.');
        alert('이 모델이 원본과 다른 비율로 결과를 돌려줘서, 칠한 영역 밖을 원본으로 유지하지 못했습니다.');
        return editedDataUrl;
      }
      const feather = options.hardEdge ? 0 : Math.max(2, Math.round(Math.max(width, height) * 0.004));
      return toDataUrl(
        blendInsideMask(
          rasterize(original, width, height),
          rasterize(edited, width, height),
          rasterize(maskImage, width, height),
          feather
        )
      );
    },
  };
}
