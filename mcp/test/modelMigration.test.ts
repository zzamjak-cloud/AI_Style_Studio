// 목록에서 빠진 모델이 저장돼 있을 때 같은 등급의 후속으로 이어지는지 확인한다.
import { describe, expect, test } from 'bun:test';

import {
  DEFAULT_IMAGE_MODEL,
  getAvailableImageModels,
  isTilemapCompatibleModel,
  normalizeImageModelId,
  TILEMAP_FIXED_IMAGE_MODEL,
} from '../../src/hooks/api/imageModels';
import { normalizeClaudeTextModel } from '../../src/lib/api/providerKeys';
import { ANALYSIS_MODELS, DEFAULT_ANALYSIS_MODEL, resolveAnalysisModel } from '../../src/types/constants';
import { resolveModel } from '../src/common';

describe('모델 교체', () => {
  test('gpt-image-2 는 목록에 없고 저장값은 2.6 선버스트로 이어진다', () => {
    expect(getAvailableImageModels().map((m) => m.id as string)).not.toContain('openai/gpt-image-2');
    for (const id of ['openai/gpt-image-2', 'gpt-image-2']) {
      expect(normalizeImageModelId(id)).toBe('openai/gpt-image-2.6-sunburst');
      expect(resolveModel(id).model.id).toBe('openai/gpt-image-2.6-sunburst');
      expect(isTilemapCompatibleModel(id)).toBe(true);
    }
    expect(normalizeImageModelId('openai/gpt-image-2.5-flare')).toBe('openai/gpt-image-2.5-flare');
  });

  test('기본 모델은 모두 고를 수 있는 목록 안에 있다', () => {
    const ids = getAvailableImageModels().map((m) => m.id);
    expect(ids).toContain(DEFAULT_IMAGE_MODEL);
    expect(ids).toContain(TILEMAP_FIXED_IMAGE_MODEL);
    expect(ANALYSIS_MODELS.map((m) => m.id)).toContain(DEFAULT_ANALYSIS_MODEL);
  });

  test('분석·Claude 저장값은 같은 등급의 후속으로 이어진다', () => {
    const ids = ANALYSIS_MODELS.map((m) => m.id as string);
    for (const old of ['google/gemini-3.8-flash', 'google/gemini-3.7-flash', 'gemini-3.7-flash']) {
      expect(resolveAnalysisModel(old)).toBe('google/gemini-4-hydrogen');
    }
    expect(resolveAnalysisModel('anthropic/claude-sonnet-5.5')).toBe('anthropic/claude-sonnet-5.6');
    expect(ids).toContain(resolveAnalysisModel('anthropic/claude-opus-5.5'));
    expect(normalizeClaudeTextModel('claude-sonnet-5-5')).toBe('claude-sonnet-5-6');
    expect(normalizeClaudeTextModel('claude-haiku-5-5')).toBe('claude-haiku-5-5');
    expect(normalizeClaudeTextModel(undefined)).toBe('claude-opus-5-6');
  });
});
