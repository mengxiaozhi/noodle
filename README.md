# mzx noodle

Skill-based agent orchestration. Built in Go.

## Install

Give this to your agent:

```md
Install Noodle and set up this project. Follow the instructions at
https://raw.githubusercontent.com/poteto/noodle/main/INSTALL.md
```

Or follow the [getting started guide](https://noodle-run.github.io/noodle/getting-started) to set up manually.

## 繁體中文工作區

在專案根目錄執行 `pnpm build`，再執行 `./bin/noodle start --paused`。這個選項會先開啟工作區，等你恢復排程後才讀取待辦清單、派發新任務。已在執行的工作不會因暫停而停止。

1. 從側欄「語言」切換繁體中文或 English。瀏覽器會記住選擇。
2. 到「AI 串接」選擇 Codex 或 Claude Code。若尚未登入，請在終端機執行頁面上的登入指令。系統只檢查 CLI 是否可用，未驗證登入或模型權限。
3. 填寫模型、技能和任務內容，再按「送出工單」。這些設定只供該張工單使用。專案預設值在 `.noodle.toml` 的 `[routing.defaults]`，修改後需重啟。
4. 到「即時動態」按「恢復排程」。此操作也會開放排程器處理其他待辦。請在可信任的專案中使用，並在「審核」檢查變更。

本專案採用 Codex 的 workspace-write 沙箱。Claude Code 執行器會略過權限檢查。監督模式控制合併審核，不限制命令的執行權限。

## Docs

Full documentation lives at [noodle-run.github.io/noodle](https://noodle-run.github.io/noodle/).

## Contributing

```sh
pnpm build    # build
pnpm check    # lint + test + vet
```
