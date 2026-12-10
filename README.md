# Muse VM 檔案總管（muse-vm-file-explorer）

在 Muse 側邊欄直接瀏覽、預覽、編輯 VM home 目錄檔案的檔案總管 space。

*A file explorer space for Muse: browse, preview and edit files in your VM home directory right from the Muse sidebar.*

![VM 檔案總管預覽](docs/preview.png)

> [!WARNING]
> **這是 Muse space 原始碼範本，不是獨立軟體。**
>
> 本專案的外殼依賴 Muse 專有的 `@hatch/space-sdk`（`package.json` 以 `file:/opt/hatch/...` 本機路徑引入）、runtime 生成的 `@space/privileged` 模組，以及 `ctx.executePrivileged` / `ctx.db` 等 Muse runtime 機制。**clone 下來無法直接 `npm install` / `bun install` 後執行**，離開 Muse 環境也無法 build。
>
> 正確用法：把這個 repo 的連結給你自己的 Muse，請它依照這份原始碼在你的帳號裡建立一個同樣的 space（見下方「安裝方式」）。

## 功能

- **瀏覽目錄**：以 VM home 目錄為根，麵包屑導航、資料夾篩選搜尋、依名稱等排序
- **預覽檔案**：文字 / Markdown / 圖片 / PDF 等常見格式直接在頁面內預覽
- **編輯檔案**：內建編輯器修改文字與 Markdown 檔，存檔前有內容驗證
- **新增**：建立新檔案或新資料夾
- **改名與移動**：重新命名、批次選取後移動到其他資料夾
- **刪除與還原**：刪除進回收筒（`~/.filebrowser-trash`），可還原，不會直接永久刪除
- **上傳檔案**：把本機檔案上傳到目前資料夾
- **操作紀錄**：每次檔案操作都寫入紀錄，可檢視與清除

## 安全模型

檔案操作由 server 端的 privileged handlers（`server/src/privileged.ts`）執行，安全設計如下：

- **根目錄限定 home**：所有路徑都限制在 VM home 目錄之內，無法存取 home 以外的檔案
- **dot-segment 封鎖**：路徑中任何以 `.` 開頭的片段（`.ssh`、`.env`、`.git` 等）一律拒絕，隱藏檔案與設定目錄不可見、不可操作
- **realpath 防 symlink 逃逸**：解析真實路徑後再驗證是否仍在 home 內，符號連結指向 home 外會被擋下
- **路徑片段驗證**：拒絕 `..`、NUL 字元與非法檔名；移動時防止把資料夾移進自己的子目錄
- **刪除進回收筒**：刪除不是永久刪除，可還原

> [!IMPORTANT]
> 這個工具能讀寫 home 目錄內**所有非隱藏檔案**（包括 `MEMORY.md`、`SOUL.md` 這類 Muse 設定與記憶檔）。它設計為在 Muse 帳號內、僅供本人使用；**切勿在未加認證的情況下把類似的檔案總管對外暴露**，那等於把整台機器的檔案交出去。

## 安裝方式

你不需要（也無法）在本機安裝執行。把下面這段話貼給你的 Muse 即可：

```text
請依照這個 repo 的原始碼，幫我建立一個 VM 檔案總管 space：
https://github.com/Arkalytix/muse-vm-file-explorer

需求：以 VM home 目錄為根瀏覽檔案，可預覽、編輯、新增、改名、
移動、上傳，刪除進回收筒可還原，並保留 dot 檔案封鎖與
realpath 防 symlink 逃逸等安全設計。
```

Muse 會讀取 repo 內的 client / server 原始碼，在你的 VM 上建立對應的 TypeScript space。`@hatch/space-sdk` 由 Muse runtime 提供，不需要另外安裝。

## 專案結構

```text
.
├── client/
│   ├── index.html          # 入口頁
│   ├── build.mjs           # 呼叫 SDK buildClient()
│   └── src/                # React 前端（App / Editor / Preview / LogPanel）
├── server/
│   └── src/
│       ├── actions.ts      # 14 個 server actions（listDir、readFile、saveFile…）
│       ├── privileged.ts   # 核心檔案系統邏輯與安全檢查
│       └── schema.ts       # 操作紀錄資料表
├── drizzle/                # 資料庫 migration
├── space.json              # space 設定（名稱、runtime）
└── package.json
```

## 致謝

架構啟發來自公開專案 [elppacore/MuseFileExplorer](https://github.com/elppacore/MuseFileExplorer)；本專案為參考其架構重新實作，非檔案複製。

## 授權

[MIT](LICENSE) © 2026 Arkalytix
