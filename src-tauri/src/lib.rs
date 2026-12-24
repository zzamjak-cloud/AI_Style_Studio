// AI Style Studio - AI 게임 아트 제작 데스크톱 애플리케이션
// Copyright (C) 2026 최진평 (Jinpyoung Choi)
//
// 이 프로그램은 자유 소프트웨어입니다. GNU 일반 공중 사용 허가서 제3판
// 또는 그 이후 판의 조건에 따라 재배포하거나 수정할 수 있습니다.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

mod bg_removal;
mod cli_agent;
mod mcp_commands;
mod mcp_runtime;
mod mcp_setup;
mod vectorize;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // 앱 업데이트 후 에이전트에 등록된 ss-mcp 사본을 새 버전으로 맞춘다
            mcp_commands::refresh_installed_server(&app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            mcp_commands::mcp_setup_status,
            mcp_commands::mcp_register,
            mcp_commands::mcp_unregister,
            mcp_commands::mcp_config_snippet,
            mcp_commands::mcp_download_server,
            cli_agent::cli_agent_status,
            cli_agent::cli_generate_image,
            cli_agent::cli_complete_text,
            bg_removal::ai_bg_status,
            bg_removal::ai_bg_install,
            bg_removal::ai_bg_remove,
            vectorize::vectorize_image
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
