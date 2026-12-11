/*
 * AI Style Studio - AI 게임 아트 제작 데스크톱 애플리케이션
 * Copyright (C) 2026 최진평 (Jinpyoung Choi)
 *
 * 이 프로그램은 자유 소프트웨어입니다. GNU 일반 공중 사용 허가서 제3판
 * 또는 그 이후 판의 조건에 따라 재배포하거나 수정할 수 있습니다.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { registerTauriCliRunner } from "./lib/services/cliAgentService";

// 구독 CLI(Antigravity·Codex) 생성 경로를 공통 클라이언트에 연결한다
registerTauriCliRunner();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
