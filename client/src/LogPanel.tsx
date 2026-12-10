// Operation log panel: every create/save/rename/move/copy/delete/
// restore/upload and validation run, newest first, straight from app.db.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ScrollText, Trash2, X, XCircle } from "lucide-react";
import { api } from "./api";
import { formatTime } from "./lib";

const OP_LABELS: Record<string, string> = {
  create: "新增",
  save: "儲存",
  rename: "改名",
  move: "移動",
  copy: "複製",
  delete: "刪除",
  restore: "還原",
  upload: "上傳",
  validate: "驗證",
};

export function LogPanel({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const log = useQuery({
    queryKey: ["op-log"],
    queryFn: () => api.listLog({ limit: 200 }),
  });

  const clear = useMutation({
    mutationFn: async () => api.clearLog({}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["op-log"] }),
  });

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[var(--bg)]">
      <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2 pt-safe">
        <span className="flex h-10 w-10 items-center justify-center text-[var(--dim)]">
          <ScrollText size={20} />
        </span>
        <h2 className="flex-1 text-base font-semibold text-[var(--text)]">
          操作記錄
        </h2>
        <button
          type="button"
          aria-label="清除全部記錄"
          disabled={clear.isPending || (log.data?.rows.length ?? 0) === 0}
          onClick={() => clear.mutate()}
          className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[var(--danger)] disabled:opacity-40"
        >
          <Trash2 size={16} />
          清除
        </button>
        <button
          type="button"
          aria-label="關閉操作記錄"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text)]"
        >
          <X size={20} />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {log.isPending ? (
          <p className="px-4 py-10 text-center text-sm text-[var(--dim)]">
            載入中…
          </p>
        ) : log.error ? (
          <p className="px-4 py-10 text-center text-sm text-[var(--danger)]">
            讀取記錄失敗，請稍後再試
          </p>
        ) : (log.data?.rows.length ?? 0) === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-[var(--dim)]">
            還沒有任何操作記錄
          </p>
        ) : (
          <ul>
            {log.data?.rows.map((row) => (
              <li
                key={row.id}
                className="flex gap-3 border-b border-[var(--border)] px-4 py-3"
              >
                <span className="mt-0.5 shrink-0">
                  {row.ok ? (
                    <CheckCircle2 size={16} className="text-[var(--ok)]" />
                  ) : (
                    <XCircle size={16} className="text-[var(--danger)]" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[var(--text)]">
                    <span className="font-medium">
                      {OP_LABELS[row.op] ?? row.op}
                    </span>{" "}
                    {row.detail}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-[var(--dim)]">
                    {row.path}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-[var(--dim)]">
                  {formatTime(row.created_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
