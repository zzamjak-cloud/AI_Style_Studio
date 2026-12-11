import { invoke } from '@tauri-apps/api/core';
import { setCliRunner, type CliImageResult } from '../api/cliAgents';

/**
 * 구독 CLI 생성 — Tauri command 경계. 실행·결과 수집은 `src-tauri/src/cli_agent.rs`.
 */

export interface CliBackendStatus {
  id: 'antigravity' | 'codex';
  label: string;
  /** 찾은 실행 파일 경로 (없으면 null) */
  path: string | null;
  note: string;
}

export function getCliAgentStatus(): Promise<CliBackendStatus[]> {
  return invoke<CliBackendStatus[]>('cli_agent_status');
}

/** 앱 시작 시 한 번 — 공통 클라이언트가 CLI 경로를 쓸 수 있게 실행기를 등록한다 */
export function registerTauriCliRunner(): void {
  setCliRunner({
    generateImage: (call) =>
      invoke<CliImageResult[]>('cli_generate_image', {
        request: {
          backend: call.backend,
          prompt: call.prompt,
          aspectRatio: call.aspectRatio ?? null,
          references: call.references ?? [],
          model: call.model ?? null,
        },
      }),
    completeText: (call) =>
      invoke<string>('cli_complete_text', {
        request: {
          backend: call.backend,
          prompt: call.prompt,
          images: call.images ?? [],
          model: call.model ?? null,
        },
      }),
  });
}
