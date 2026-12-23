# Judy Mods for Codex

將 [Judy Liao 的 Claude Mods](https://github.com/judybabe/claude-mods) 的用量顯示與跨對話編輯檢查移植至 Codex CLI。兩個外掛可分別安裝，使用 Node.js 20+，沒有 npm 依賴。直接啟動 `codex`，不需 tmux、別名或常駐服務。

## 安裝

需要支援 `codex plugin add` 和 `/hooks` 的 Codex CLI、Git，以及 CLI 執行環境中可找到的 Node.js。在 WSL 請使用 Linux 版工具。若曾安裝舊市集，先執行下方「舊版移轉」。

建議使用 Codex CLI 0.179.0。私有庫需要 Git 讀取權限，下例採用 SSH。使用 HTTPS 憑證時，第一行可改成 `codex plugin marketplace add Aida512034/codex-mods`。

```sh
codex plugin marketplace add git@github.com:Aida512034/codex-mods.git
codex plugin add usage-band@judy-mods
codex plugin add edit-guard@judy-mods
```

已在本機取得這個資料夾時，可在根目錄用 `codex plugin marketplace add .` 取代第一行。保留原始目錄供更新。

已從 Git 安裝 judy-mods 的使用者可執行 `codex plugin marketplace upgrade judy-mods`，再執行 `codex plugin add usage-band@judy-mods` 並用 `codex plugin list` 確認版本 1.2.0。edit-guard 維持 1.1.0。

## 開啟常駐狀態列

1. 重新啟動 `codex`，開啟新對話，輸入 `/statusline`，選擇 **Choose a status line provider**。
2. 選 **Usage Band · 完整** 或 **Usage Band · 精簡**。Codex 會保存選擇，之後只需執行 `codex`。選 **Default status line** 可還原內建列。切換模型與推理強度請輸入 `/model`，狀態列上的文字只作提示。
3. 如需編輯防護與交接提醒，在 `/hooks` 檢查並信任相應 Hook。常駐列獨立於這些 Hook。若沒有選單，檢查版本、管理政策與 `features.tui_extensions_statusline` 是否遭停用。若沒有選項，確認 `codex mcp list` 顯示 judy-usage 已啟用，退出選單後按 F2 看錯誤。

## 使用

**usage-band 1.2.0** 使用 Codex 的[原生狀態列協定](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/skills/src/assets/samples/create-statusline/SKILL.md)。Codex 將目前對話的狀態傳給外掛內的本機 Node.js 程序，包含模型、路徑、用量、額度等欄位。狀態列程序不寫入快照、不呼叫模型、不連外。精簡版只顯示模型、切換提示、進度條與剩餘比例。完整版另有已用比例、容量、重置倒數、專案資料夾和執行狀態，取代內建列，不保留 Git 分支。進度條填滿部分代表已用量。範例數字如下。

```text
上下文 █████▌░░ 用68% 餘32% 258K
5h ██▍░░░░░ 用30% 餘70% 2時15分
本週 ██████▌░ 用81% 餘19% 3天5時
```

低於 60% 為綠色，60% 起黃色，85% 起紅色。缺資料顯示 —。額度倒數結束時等待 Codex 更新，使用 `/status` 可查額度。狀態列優先使用 Codex 的上下文百分比，缺值才用 token 數估算。

獨立的 Stop Hook 讀取對話紀錄末尾最多 4 MiB，按最後一次 total_tokens 估計用量，與常駐列可能略有差異。預設只在跨過 70% 或 85% 時提醒。需要舊版每輪通知時設定 `JUDY_BAND_MODE=always`。用 `$usage-band` 查上輪摘要，`$handoff` 會請模型在專案 handoffs/ 建立交接文件，不會自動清除對話。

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
