// Full-page read-only preview for one file: rendered Markdown, plain
// text/code, images, PDFs (via the SDK PdfViewer fed a Blob URL built
// from the returned bytes), and a metadata + download view for binaries.

import { useEffect, useMemo } from "react";
import { ArrowLeft, Download, FileWarning, Pencil } from "lucide-react";
import { PdfViewer } from "@hatch/space-sdk/pdf";
import {
base64ToBytes,
baseName,
downloadBase64,
formatSize,
formatTime,
isMarkdownName,
renderMarkdown,
type FileData,
} from "./lib";

export function Preview({
  path,
  data,
  onBack,
  onEdit,
}: {
  path: string;
  data: FileData;
  onBack: () => void;
  onEdit: () => void;
}) {
  const name = baseName(path);
  const isMd = isMarkdownName(name);

  const pdfUrl = useMemo(() => {
    if (data.kind !== "pdf" || !data.dataBase64) return null;
    const bytes = base64ToBytes(data.dataBase64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: "application/pdf",
    });
    return URL.createObjectURL(blob);
  }, [data]);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const canDownload = data.kind !== "text" ? data.dataBase64 != null : true;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[var(--bg)]">
      <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2 pt-safe">
        <button
          type="button"
          aria-label="返回列表"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text)]"
        >
          <ArrowLeft size={20} />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate font-mono text-sm font-medium text-[var(--text)]">
            {name}
          </p>
          <p className="truncate font-mono text-[11px] text-[var(--dim)]">
            {formatSize(data.size)} · {formatTime(data.mtime)}
          </p>
        </div>
        {data.kind === "text" ? (
          <button
            type="button"
            aria-label="編輯這個檔案"
            onClick={onEdit}
            className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[var(--text)]"
          >
            <Pencil size={16} />
            編輯
          </button>
        ) : null}
        {canDownload ? (
          <button
            type="button"
            aria-label="下載這個檔案"
            onClick={() => {
              if (data.kind === "text" && data.content != null) {
                const blob = new Blob([data.content], {
                  type: "text/plain;charset=utf-8",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = name;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 5000);
              } else if (data.dataBase64) {
                downloadBase64(name, data.dataBase64, data.mime);
              }
            }}
            className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[var(--text)]"
          >
            <Download size={16} />
            下載
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {data.kind === "text" && data.content != null ? (
          isMd ? (
            <div className="px-4 py-4">
              <div
                className="md-body mx-auto max-w-3xl"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdown(data.content) || "<p>（空白）</p>",
                }}
              />
            </div>
          ) : (
            <pre className="overflow-x-auto px-4 py-4 font-mono text-[13px] leading-6 text-[var(--text)]">
              {data.content}
            </pre>
          )
        ) : data.kind === "image" && data.dataBase64 ? (
          <div className="flex min-h-full items-start justify-center p-4">
            <img
              src={`data:${data.mime};base64,${data.dataBase64}`}
              alt={name}
              className="max-w-full rounded-lg"
            />
          </div>
        ) : data.kind === "pdf" && pdfUrl ? (
          <PdfViewer
            src={pdfUrl}
            ariaLabel={`預覽 ${name}`}
            labels={{
              loading: "正在載入 PDF…",
              loadError: "無法開啟這個 PDF",
              pageError: "這一頁無法顯示",
              previousPage: "上一頁",
              nextPage: "下一頁",
              pageIndicator: (page, total) => `第 ${page} 頁，共 ${total} 頁`,
              navigationAriaLabel: "PDF 頁面導覽",
              pageAriaLabel: (page, total) => `第 ${page} 頁，共 ${total} 頁`,
            }}
            className="h-full w-full"
          />
        ) : (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <FileWarning size={36} className="text-[var(--dim)]" />
            <p className="mt-4 text-sm font-medium text-[var(--text)]">
              這個檔案無法在這裡預覽
            </p>
            <p className="mt-1 font-mono text-xs text-[var(--dim)]">
              {name} · {formatSize(data.size)}
              {data.dataBase64 == null && data.kind === "binary"
                ? " · 檔案太大，無法下載"
                : ""}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
