// Full-page text/Markdown editor. Markdown files open in preview mode;
// the toolbar is one row （關閉 / 儲存 / 預覽·編輯 / ☰ menu). The menu
// carries 尋找、自動換行、行號、下載、驗證. Saving writes the real file
// on disk through the saveFile action and reports lint issues inline.

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
Check,
ChevronDown,
ChevronUp,
Download,
Eye,
ListChecks,
Menu,
Pencil,
Save,
Search,
X,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
baseName,
downloadText,
isMarkdownName,
renderMarkdown,
type LintIssue,
} from "./lib";

type SaveResult = ApiResponse<typeof api, "saveFile">;
const FIELDS = actionFields<typeof Actions>();
type ValidateResult = ApiResponse<typeof api, "validateContent">;

export function Editor({
  path,
  initialContent,
  onClose,
  onSaved,
}: {
  path: string;
  initialContent: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const name = baseName(path);
  const isMd = isMarkdownName(name);
  const [content, setContent] = useState(initialContent);
  const [savedContent, setSavedContent] = useState(initialContent);
  const [mode, setMode] = useState<"preview" | "edit">(isMd ? "preview" : "edit");
  const [wrap, setWrap] = useState(true);
  const [lineNumbers, setLineNumbers] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [findIndex, setFindIndex] = useState(0);
  const [confirmClose, setConfirmClose] = useState(false);
  const [issues, setIssues] = useState<LintIssue[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const dirty = content !== savedContent;

  const save = useMutation({
    mutationFn: async () => api.saveFile({ path, content }),
    onSuccess: (result: SaveResult) => {
      setSavedContent(content);
      setIssues(result.issues);
      setNotice(
        result.issues.length === 0
          ? "已儲存到磁碟"
          : `已儲存；檢查發現 ${result.issues.length} 個問題（${result.errors} 錯誤、${result.warnings} 警告）`,
      );
      onSaved();
    },
    onError: (e) => setNotice(`儲存失敗：${e instanceof Error ? e.message : String(e)}`),
  });

  const validate = useMutation({
    mutationFn: async () => api.validateContent({ name, content }),
    onSuccess: (result: ValidateResult) => {
      setIssues(result.issues);
      setNotice(
        result.issues.length === 0
          ? "驗證通過，沒有問題"
          : `驗證：${result.issues.length} 個問題（${result.errors} 錯誤、${result.warnings} 警告）`,
      );
    },
    onError: (e) => setNotice(`驗證失敗：${e instanceof Error ? e.message : String(e)}`),
  });

  const matches = useMemo(() => {
    if (!findText) return [] as number[];
    const out: number[] = [];
    let from = 0;
    for (;;) {
      const idx = content.indexOf(findText, from);
      if (idx < 0) break;
      out.push(idx);
      from = idx + Math.max(1, findText.length);
      if (out.length > 5000) break;
    }
    return out;
  }, [content, findText]);

  useEffect(() => {
    setFindIndex(0);
  }, [findText]);

  const jumpToMatch = (which: number) => {
    const ta = textareaRef.current;
    if (!ta || matches.length === 0) return;
    const idx = ((which % matches.length) + matches.length) % matches.length;
    setFindIndex(idx);
    const start = matches[idx];
    if (start == null) return;
    ta.focus();
    ta.setSelectionRange(start, start + findText.length);
    // Scroll the match roughly into view by line proportion.
    const before = content.slice(0, start);
    const lineNo = before.split("\n").length;
    const totalLines = Math.max(1, content.split("\n").length);
    ta.scrollTop = Math.max(0, (lineNo / totalLines) * ta.scrollHeight - 80);
  };

  const requestClose = () => {
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  const lineCount = useMemo(() => content.split("\n").length, [content]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[var(--bg)]">
      {/* Toolbar */}
      <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2 pt-safe">
        <button
          type="button"
          aria-label="關閉編輯器"
          onClick={requestClose}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text)]"
        >
          <X size={20} />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate font-mono text-sm font-medium text-[var(--text)]">
            {name}
            {dirty ? <span className="text-[var(--accent)]"> •</span> : null}
          </p>
          <p className="truncate font-mono text-[11px] text-[var(--dim)]">{path}</p>
        </div>
        <button
          type="button"
          aria-label="儲存"
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate()}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-white disabled:opacity-40"
        >
          <Save size={16} />
          儲存
        </button>
        {isMd ? (
          <button
            type="button"
            aria-label={mode === "preview" ? "切換到編輯" : "切換到預覽"}
            onClick={() => setMode(mode === "preview" ? "edit" : "preview")}
            className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[var(--text)]"
          >
            {mode === "preview" ? <Pencil size={16} /> : <Eye size={16} />}
            {mode === "preview" ? "編輯" : "預覽"}
          </button>
        ) : null}
        <div className="relative">
          <button
            type="button"
            aria-label="更多編輯選項"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text)]"
          >
            <Menu size={20} />
          </button>
          {menuOpen ? (
            <>
              <button
                type="button"
                aria-label="關閉選單"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
                <MenuItem
                  icon={<Search size={16} />}
                  label="尋找"
                  onClick={() => {
                    setMenuOpen(false);
                    setMode("edit");
                    setFindOpen(true);
                  }}
                />
                <MenuItem
                  icon={<ListChecks size={16} />}
                  label={validate.isPending ? "驗證中…" : "驗證內容"}
                  onClick={() => {
                    setMenuOpen(false);
                    validate.mutate();
                  }}
                />
                <MenuItem
                  icon={<Download size={16} />}
                  label="下載這個檔案"
                  onClick={() => {
                    setMenuOpen(false);
                    downloadText(name, content);
                  }}
                />
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={wrap}
                    onChange={(e) => setWrap(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  自動換行
                </label>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={lineNumbers}
                    onChange={(e) => setLineNumbers(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  顯示行號
                </label>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Find bar */}
      {findOpen && mode === "edit" ? (
        <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
          <Search size={16} className="shrink-0 text-[var(--dim)]" />
          <input
            aria-label="尋找文字"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") jumpToMatch(findIndex + 1);
            }}
            placeholder="尋找…"
            className="min-w-0 flex-1 bg-transparent font-mono text-sm text-[var(--text)] outline-none"
          />
          <span className="shrink-0 text-xs text-[var(--dim)]">
            {findText
              ? matches.length === 0
                ? "找不到"
                : `${findIndex + 1} / ${matches.length}`
              : ""}
          </span>
          <button
            type="button"
            aria-label="上一個符合"
            onClick={() => jumpToMatch(findIndex - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text)]"
          >
            <ChevronUp size={16} />
          </button>
          <button
            type="button"
            aria-label="下一個符合"
            onClick={() => jumpToMatch(findIndex + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text)]"
          >
            <ChevronDown size={16} />
          </button>
          <button
            type="button"
            aria-label="關閉尋找"
            onClick={() => setFindOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text)]"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}

      {/* Notice + issues */}
      {notice ? (
        <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--text)]">
          <Check size={15} className="shrink-0 text-[var(--accent)]" />
          <span className="min-w-0 flex-1">{notice}</span>
          <button
            type="button"
            aria-label="關閉提示"
            onClick={() => setNotice(null)}
            className="flex h-7 w-7 items-center justify-center rounded-md"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}
      {issues && issues.length > 0 ? (
        <div className="max-h-36 overflow-y-auto border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
          {issues.slice(0, 50).map((issue, i) => (
            <p key={i} className="py-0.5 font-mono text-xs text-[var(--text)]">
              <span
                className={
                  issue.severity === "error"
                    ? "text-[var(--danger)]"
                    : issue.severity === "warning"
                      ? "text-[var(--warn)]"
                      : "text-[var(--dim)]"
                }
              >
                第 {issue.line} 行
              </span>{" "}
              {issue.message}
            </p>
          ))}
        </div>
      ) : null}

      {/* Body */}
      {mode === "preview" && isMd ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div
            className="md-body mx-auto max-w-3xl"
            dangerouslySetInnerHTML={{
              __html: renderMarkdown(content) || "<p>（空白）</p>",
            }}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 bg-[var(--surface)]">
          {lineNumbers ? (
            <div
              ref={gutterRef}
              aria-hidden
              className="w-11 shrink-0 select-none overflow-hidden border-r border-[var(--border)] py-3 pr-2 text-right font-mono text-[13px] leading-6 text-[var(--dim)]"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
          ) : null}
          <textarea
            ref={textareaRef}
            aria-label={`編輯 ${name}`}
            {...FIELDS.saveFile.content}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onScroll={(e) => {
              if (gutterRef.current) {
                gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            wrap={wrap ? "soft" : "off"}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="min-w-0 flex-1 resize-none bg-transparent px-3 py-3 font-mono text-base leading-6 text-[var(--text)] outline-none"
          />
        </div>
      )}

      {/* Unsaved-changes confirm */}
      {confirmClose ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-6">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl">
            <h2 className="text-base font-semibold text-[var(--text)]">
              有尚未儲存的變更
            </h2>
            <p className="mt-2 text-sm text-[var(--dim)]">
              「{name}」已經修改但還沒寫回磁碟，要先儲存嗎？
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  save.mutate(undefined, {
                    onSuccess: () => {
                      setConfirmClose(false);
                      onClose();
                    },
                    onError: () => setConfirmClose(false),
                  });
                }}
                className="h-11 rounded-xl bg-[var(--accent)] text-sm font-medium text-white"
              >
                儲存並關閉
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClose(false);
                  onClose();
                }}
                className="h-11 rounded-xl bg-[var(--surface-alt)] text-sm font-medium text-[var(--danger)]"
              >
                不儲存，直接關閉
              </button>
              <button
                type="button"
                onClick={() => setConfirmClose(false)}
                className="h-11 rounded-xl text-sm text-[var(--text)]"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[var(--text)]"
    >
      <span className="text-[var(--dim)]">{icon}</span>
      {label}
    </button>
  );
}
