// 구독 CLI(Antigravity·Codex) 기반 생성 — 공통 클라이언트(openrouter.ts)가 쓰는 라우팅·주입 지점.
// 이 파일은 MCP 서버(`mcp/`)에도 번들되므로 Tauri 를 import 하지 않는다.
// 앱은 시작 시 `cliAgentsTauri.ts` 가 Tauri command 로 실행기를 등록하고, MCP 는 등록하지 않는다(키 경로만 사용).

import type { ProviderKeys } from './providerKeys';

export type CliBackend = 'antigravity' | 'codex';

export const CLI_BACKEND_LABEL: Record<CliBackend, string> = {
  antigravity: 'Antigravity CLI',
  codex: 'Codex CLI',
};

export interface CliImageCall {
  backend: CliBackend;
  prompt: string;
  aspectRatio?: string;
  /** 참조 이미지 data URL */
  references?: string[];
  /** 오케스트레이션 에이전트 모델 (Codex 필수) */
  model?: string;
}

export interface CliTextCall {
  backend: CliBackend;
  prompt: string;
  images?: string[];
  model?: string;
}

export interface CliImageResult {
  base64: string;
  mediaType: string;
}

export interface CliRunner {
  generateImage(call: CliImageCall): Promise<CliImageResult[]>;
  completeText(call: CliTextCall): Promise<string>;
}

let runner: CliRunner | null = null;

export function setCliRunner(next: CliRunner | null): void {
  runner = next;
}

export function getCliRunner(): CliRunner {
  if (!runner) {
    throw new Error('구독 CLI 생성은 데스크톱 앱에서만 쓸 수 있습니다. API 키를 설정하세요.');
  }
  return runner;
}

/** 이미지 모델 → 구독 CLI. 켜져 있으면 같은 제공사의 API 키보다 우선한다(사용자가 구독 사용을 명시적으로 골랐다). */
export function cliBackendForImageModel(model: string, keys: ProviderKeys): CliBackend | null {
  if (model.startsWith('google/') && keys.cliAntigravity) return 'antigravity';
  if (model.startsWith('openai/') && keys.cliCodex) return 'codex';
  return null;
}

/** 텍스트(분석·요약)용 CLI — API 키가 하나도 맞지 않을 때의 마지막 경로. Antigravity 우선. */
export function cliBackendForText(keys: ProviderKeys): CliBackend | null {
  if (keys.cliAntigravity) return 'antigravity';
  if (keys.cliCodex) return 'codex';
  return null;
}

export function cliModelFor(backend: CliBackend, keys: ProviderKeys): string | undefined {
  return backend === 'codex' ? keys.codexModel : undefined;
}
