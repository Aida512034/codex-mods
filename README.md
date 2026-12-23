# Judy Mods for Codex

將 [Judy Liao 的 Claude Mods](https://github.com/judybabe/claude-mods) 的用量顯示與跨對話編輯檢查移植至 Codex CLI。兩個外掛可分別安裝，使用 Node.js 20+，沒有 npm 依賴。直接啟動 `codex`，不需 tmux、別名或常駐服務。

## 安裝

需要支援 `codex plugin add` 和 `/hooks` 的 Codex CLI、Git，以及 CLI 執行環境中可找到的 Node.js。在 WSL 請使用 Linux 版工具。若曾安裝舊市集，先執行下方「舊版移轉」。

私有庫需要 Git 讀取權限。

```sh
codex plugin marketplace add Aida512034/codex-mods
codex plugin add usage-band@judy-mods
codex plugin add edit-guard@judy-mods
```

已在本機取得這個資料夾時，可在根目錄用 `codex plugin marketplace add .` 取代第一行。保留原始目錄供更新。

啟動 `codex`，在 `/hooks` 檢查並信任這兩個外掛的五個 Hook。更新後若定義變動，請重新檢視。之後照常執行 `codex`。在 `/statusline` 勾選 model-with-reasoning、context-used、five-hour-limit 和 weekly-limit 可常駐顯示原生數字。外掛不修改個人狀態列。

## 使用

**usage-band** 在 Stop 事件讀取當前對話紀錄末尾最多 4 MiB 的 token_count，透過 systemMessage 顯示每輪快照。部分 CLI 會將提示收到 F2 警告清單。這是文字進度條，沒有可點擊按鈕。用 `/model` 開啟原生模型與推理強度選單，`/status` 查最新額度。範例如下。

```text
上下文估計 █████░░░ 用 68% 餘 32%
5 小時 ██░░░░░░ 用 30% 餘 70%
本週 ██████░░ 用 81% 餘 19%
```

上下文依最後一次 total_tokens 除以 model_context_window 估算，可能與原生數字有差距。額度重置時間以台灣時區顯示。無資料顯示 —，不會另外送出模型請求。若只要 70% 和 85% 的跨門檻通知，可以在啟動前設定環境變數 `JUDY_BAND_MODE=alerts`。用 `$usage-band` 查上輪摘要，`$handoff` 會請模型在專案 handoffs/ 建立交接文件，不會自動清除對話。

**edit-guard** 只保護啟用 Hook 的 apply_patch。其他對話在 30 分鐘內改過同一路徑就會攔截。確認後單獨輸入「確認修改 」加畫面上的八碼。限下一個確認回合、同一組路徑及相同衝突紀錄一次，五分鐘後失效。核准綁定路徑而非差異內容。Shell、編輯器與 MCP 的修改不受保護，同時開始的兩次修改仍可能衝突。此工具不提供安全隔離。

兩者都在 CODEX_HOME 下的 judy-mods/ 寫本機紀錄，預設位於 ~/.codex/judy-mods/。包含檔案路徑、工作階段雜湊、用量摘要及暫時確認資訊。超過時限的編輯紀錄於下次檢查清理，摘要會保留。

## 舊版移轉

只適用曾安裝 judy-codex 的使用者。先停用或移除舊版以避免同時執行兩組 Hook。移除不會刪除專案檔案。

```sh
codex plugin remove usage-band@judy-codex
codex plugin remove edit-guard@judy-codex
```

## 驗證與移除

用 `codex plugin list` 確認版本，在測試對話完成一輪後檢查提示與 F2。可用 `node test.cjs` 在臨時目錄模擬事件。測試不會啟動模型。

```sh
codex plugin remove usage-band@judy-mods
codex plugin remove edit-guard@judy-mods
codex plugin marketplace remove judy-mods
```

MIT 授權，見 LICENSE。
