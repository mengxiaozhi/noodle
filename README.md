# mzx noodle

Skill-based agent orchestration. Built in Go.

## 安裝個人版 mxz_noodel

請先安裝 Go、Node.js、Git 和 pnpm，然後在原始碼目錄執行以下指令。

```sh
pnpm install --frozen-lockfile
pnpm install:mxz
```

這會把內含網頁介面的執行檔安裝到 `~/.local/bin/mxz_noodel`（Windows 為 `mxz_noodel.exe`），保留原版 `noodle`。請確認 `~/.local/bin` 在 `PATH` 中。更新原始碼後，重跑 `pnpm install:mxz` 即可更新個人版。

進入想管理的 Git 專案後，在終端機執行以下指令。

```sh
mxz_noodel --version  # 確認輸出以 mxz_noodel 開頭
mxz_noodel            # 開啟工作區，預設暫停排程
```

要立即啟動排程可用 `mxz_noodel start`。兩個版本在同一專案共用 `.noodle.toml` 和 `.noodle/`，切換前請先停止該專案正在執行的版本。

若只想打包，在原始碼目錄執行 `pnpm build`，即可將 `bin/mxz_noodel` 複製到其他目錄使用。請保留檔名，程式會依名稱選擇啟動方式。

## 繁體中文工作區

`mxz_noodel` 等同於 `mxz_noodel start --paused`。等你恢復排程後才讀取待辦清單、派發新任務。已在執行的工作不會因暫停而停止。

1. 從側欄「語言」切換繁體中文或 English。瀏覽器會記住選擇。
2. 到「AI 串接」選擇 Codex、Claude Code 或 Gemini CLI。若尚未登入，請在終端機執行頁面上的登入指令。系統只檢查 CLI 是否可用，未驗證登入或模型權限。
3. 填寫模型、技能和任務內容，再按「送出工單」。這些設定只供該張工單使用。專案預設值在 `.noodle.toml` 的 `[routing.defaults]`，修改後需重啟。
4. 到「即時動態」按「恢復排程」。此操作也會開放排程器處理其他待辦。請在可信任的專案中使用，並在「審核」檢查變更。

## 圖形化設定

在「設定」調整這個專案的模型、並行上限、執行環境與伺服器連接埠。儲存會更新專案根目錄的 `.noodle.toml`。等執行中的工單結束後，重新啟動工作區套用變更。如果檔案已在其他地方修改，請先保留需要的草稿，再按「重新載入」。

## 多專案管理

在每個專案的根目錄各執行一次 `mxz_noodel`。各專案保有自己的 `.noodle/` 資料與排程。從任一工作區的「專案」頁即可查看各專案的線上狀態、執行中的助手、工單及待審核數量，切換工作區，或暫停與恢復指定專案的排程。

輸入現有資料夾的絕對路徑可將它加入清單。加入或移除資料夾不會啟動或停止該專案，也不會刪除檔案。離線專案需在其資料夾執行 `mxz_noodel` 後才能操作。

本專案採用 Codex 的 workspace-write 沙箱。Claude Code 執行器會略過權限檢查。監督模式控制合併審核，不限制命令的執行權限。

## Git 管理與內建 IDE

- 「Git 管理」顯示目前工作區的本機及遠端追蹤分支、最近 60 筆提交和檔案變更。分開選擇已暫存及未暫存版本檢視差異。暫存與取消暫存會處理整個檔案。重新命名會分列為新增與刪除。
- 「內建 IDE」可從檔案樹、路徑搜尋或 Git 差異開啟檔案。按 Ctrl / ⌘ + F 搜尋，Ctrl / ⌘ + S 儲存。若檔案已從外部修改，請先複製草稿再重新載入。
- 請從本機程式提供的網址開啟這兩頁。編輯限於 Git 專案內現有的 UTF-8 文字檔，單檔上限 1 MiB。未追蹤且被 Git 忽略的檔案、符號連結及受保護路徑（例如 `.git`、`.noodle`、`.codex` 和 `.env*`）無法編輯。

## Gemini CLI

安裝 [Gemini CLI](https://geminicli.com/docs/get-started/installation/) 後，先在終端執行 `gemini` 完成登入。請確保啟動 mzx noodle 的終端可執行 `gemini`，或在 `.noodle.toml` 的 `[agents.gemini]` 設定 `path` 指向執行檔所在目錄。重新啟動後，在「AI 串接」選擇 Gemini CLI，使用 `auto` 或帳號支援的模型名稱。工單透過標準輸入傳入，使用 CLI 的預設授權模式。每張工單可獨立選擇模型。

## Docs

Full documentation lives at [noodle-run.github.io/noodle](https://noodle-run.github.io/noodle/).

## Contributing

```sh
pnpm build    # build
pnpm check    # lint + test + vet
```
