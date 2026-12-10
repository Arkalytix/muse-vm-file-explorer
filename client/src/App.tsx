// VM 檔案總管 — a file manager over the VM's real home directory.
// The listing is read live from disk on every navigation; every mutation
// goes through a server action that performs it on the real filesystem
// and writes an operation-log row.

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
ArrowDownWideNarrow,
CheckSquare,
ChevronRight,
Copy,
File,
FilePlus2,
FileText,
Folder,
FolderPlus,
Home,
Image as ImageIcon,
ListChecks,
MoreHorizontal,
Move,
Pencil,
Plus,
RotateCcw,
ScrollText,
Search,
Trash2,
Upload,
X,
} from "lucide-react";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { Editor } from "./Editor";
import { LogPanel } from "./LogPanel";
import { Preview } from "./Preview";
import {
baseName,
extOf,
fileToBase64,
formatSize,
formatTime,
isTextName,
joinPath,
parentPath,
type Entry,
} from "./lib";

type SortKey = "name" | "mtime" | "size";
const FIELDS = actionFields<typeof Actions>();
type OpenState = { path: string; mode: "preview" | "edit" } | null;
type TrashItem = { from: string; trash: string };

const SORT_LABELS: Record<SortKey, string> = {
  name: "名稱",
  mtime: "修改時間",
  size: "大小",
};

function entryIcon(entry: Entry) {
  if (entry.type === "folder")
    return <Folder size={22} className="text-[var(--accent)]" fill="var(--accent-soft)" />;
  const ext = extOf(entry.name);
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "avif"].includes(ext))
    return <ImageIcon size={22} className="text-[var(--dim)]" />;
  if (isTextName(entry.name))
    return <FileText size={22} className="text-[var(--dim)]" />;
  return <File size={22} className="text-[var(--dim)]" />;
}

export function App() {
  const queryClient = useQueryClient();
  const [currentPath, setCurrentPath] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [filter, setFilter] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<OpenState>(null);
  const [showLog, setShowLog] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTrash, setLastTrash] = useState<TrashItem[] | null>(null);

  // Modals
  const [createKind, setCreateKind] = useState<"file" | "folder" | null>(null);
  const [createName, setCreateName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [moveMode, setMoveMode] = useState<"move" | "copy" | null>(null);
  const [moveTargets, setMoveTargets] = useState<string[]>([]);
  const [deleteTargets, setDeleteTargets] = useState<string[] | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [validateResult, setValidateResult] = useState<{
    name: string;
    result: ApiResponse<typeof api, "validateFile">;
  } | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const dir = useQuery({
    queryKey: ["dir", currentPath],
    queryFn: () => api.listDir({ path: currentPath }),
  });

  const folders = useQuery({
    queryKey: ["folders"],
    queryFn: () => api.listFolders({}),
    enabled: moveMode != null,
  });

  const fileData = useQuery({
    queryKey: ["file", open?.path ?? ""],
    queryFn: () => api.readFile({ path: open?.path ?? "" }),
    enabled: open != null,
  });

  const invalidateDir = () => {
    queryClient.invalidateQueries({ queryKey: ["dir"] });
    queryClient.invalidateQueries({ queryKey: ["folders"] });
    queryClient.invalidateQueries({ queryKey: ["op-log"] });
  };

  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : String(e));

  const createMut = useMutation({
    mutationFn: async () =>
      api.createEntry({
        dir: currentPath,
        name: createName.trim(),
        kind: createKind ?? "file",
      }),
    onSuccess: (_r, _v, _c) => {
      const kind = createKind;
      const name = createName.trim();
      setCreateKind(null);
      setCreateName("");
      setCreateError(null);
      invalidateDir();
      if (kind === "file") {
        setOpen({ path: joinPath(currentPath, name), mode: "edit" });
      }
    },
    onError: (e) => setCreateError(e instanceof Error ? e.message : String(e)),
  });

  const renameMut = useMutation({
    mutationFn: async () =>
      api.renameEntry({
        path: joinPath(currentPath, renameTarget ?? ""),
        newName: renameName.trim(),
      }),
    onSuccess: () => {
      setRenameTarget(null);
      setRenameError(null);
      invalidateDir();
    },
    onError: (e) => setRenameError(e instanceof Error ? e.message : String(e)),
  });

  const moveMut = useMutation({
    mutationFn: async (destDir: string) =>
      api.moveEntries({
        paths: moveTargets,
        destDir,
        mode: moveMode ?? "move",
        uniqueNames: (moveMode ?? "move") === "copy",
      }),
    onSuccess: () => {
      setMoveMode(null);
      setMoveTargets([]);
      setSelected(new Set());
      setSelectMode(false);
      invalidateDir();
    },
    onError: fail,
  });

  const deleteMut = useMutation({
    mutationFn: async (paths: string[]) => api.deleteEntries({ paths }),
    onSuccess: (result) => {
      setLastTrash(result.items);
      setDeleteTargets(null);
      setSelected(new Set());
      setSelectMode(false);
      invalidateDir();
    },
    onError: fail,
  });

  const restoreMut = useMutation({
    mutationFn: async (items: TrashItem[]) =>
      api.restoreEntries({
        items: items.map((it) => ({
          trash: it.trash,
          dir: parentPath(it.from),
          name: baseName(it.from),
        })),
      }),
    onSuccess: () => {
      setLastTrash(null);
      invalidateDir();
    },
    onError: fail,
  });

  const uploadMut = useMutation({
    mutationFn: async (file: globalThis.File) =>
      api.uploadFile({
        dir: currentPath,
        name: file.name,
        dataBase64: await fileToBase64(file),
      }),
    onSuccess: () => invalidateDir(),
    onError: fail,
  });

  const validateMut = useMutation({
    mutationFn: async (name: string) =>
      api.validateFile({ path: joinPath(currentPath, name) }),
    onSuccess: (result, name) => {
      setValidateResult({ name, result });
      queryClient.invalidateQueries({ queryKey: ["op-log"] });
    },
    onError: fail,
  });

  // Clear the restore banner after a while.
  useEffect(() => {
    if (!lastTrash) return;
    const t = setTimeout(() => setLastTrash(null), 15000);
    return () => clearTimeout(t);
  }, [lastTrash]);

  // Reset transient state when navigating.
  useEffect(() => {
    setSelected(new Set());
    setSelectMode(false);
    setFilter("");
    setMenuFor(null);
  }, [currentPath]);

  const entries = useMemo(() => {
    const raw = dir.data?.entries ?? [];
    const filtered = filter
      ? raw.filter((e) => e.name.toLowerCase().includes(filter.toLowerCase()))
      : raw;
    const sorted = [...filtered].sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      if (sortKey === "name") return a.name.localeCompare(b.name, "zh-Hant");
      if (sortKey === "mtime") return b.mtime.localeCompare(a.mtime);
      return b.size - a.size;
    });
    return sorted;
  }, [dir.data, filter, sortKey]);

  const crumbs = useMemo(
    () => (currentPath ? currentPath.split("/") : []),
    [currentPath],
  );

  const toggleSelect = (name: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const startMove = (mode: "move" | "copy", names: string[]) => {
    setMoveTargets(names.map((n) => joinPath(currentPath, n)));
    setMoveMode(mode);
    setMenuFor(null);
  };

  const openEntry = (entry: Entry) => {
    if (selectMode) {
      toggleSelect(entry.name);
      return;
    }
    if (entry.type === "folder") {
      setCurrentPath(joinPath(currentPath, entry.name));
    } else {
      setOpen({ path: joinPath(currentPath, entry.name), mode: "preview" });
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* Header: breadcrumb + actions */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)] pt-safe">
        <nav
          aria-label="目前路徑"
          className="flex items-center gap-0.5 overflow-x-auto px-3 pb-1 pt-2 font-mono text-sm"
        >
          <button
            type="button"
            onClick={() => setCurrentPath("")}
            className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 font-medium text-[var(--accent)]"
          >
            <Home size={15} />
            主目錄
          </button>
          {crumbs.map((seg, i) => {
            const target = crumbs.slice(0, i + 1).join("/");
            return (
              <span key={target} className="flex shrink-0 items-center gap-0.5">
                <ChevronRight size={13} className="text-[var(--dim)]" />
                <button
                  type="button"
                  onClick={() => setCurrentPath(target)}
                  className={`rounded-md px-1.5 py-1 ${
                    i === crumbs.length - 1
                      ? "font-medium text-[var(--text)]"
                      : "text-[var(--accent)]"
                  }`}
                >
                  {seg}
                </button>
              </span>
            );
          })}
        </nav>

        {selectMode ? (
          <div className="flex items-center gap-1 px-3 pb-2">
            <span className="flex-1 text-sm font-medium text-[var(--text)]">
              已選 {selected.size} 項
            </span>
            <HeaderAction
              label="移動"
              icon={<Move size={16} />}
              disabled={selected.size === 0}
              onClick={() => startMove("move", [...selected])}
            />
            <HeaderAction
              label="複製"
              icon={<Copy size={16} />}
              disabled={selected.size === 0}
              onClick={() => startMove("copy", [...selected])}
            />
            <HeaderAction
              label="刪除"
              danger
              icon={<Trash2 size={16} />}
              disabled={selected.size === 0}
              onClick={() =>
                setDeleteTargets([...selected].map((n) => joinPath(currentPath, n)))
              }
            />
            <HeaderAction
              label="取消"
              icon={<X size={16} />}
              onClick={() => {
                setSelectMode(false);
                setSelected(new Set());
              }}
            />
          </div>
        ) : (
          <div className="flex items-center gap-1 px-3 pb-2">
            <div className="relative">
              <button
                type="button"
                aria-label="新增檔案、資料夾或上傳"
                aria-expanded={addMenuOpen}
                onClick={() => setAddMenuOpen((v) => !v)}
                className="flex h-9 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-white"
              >
                <Plus size={16} />
                新增
              </button>
              {addMenuOpen ? (
                <>
                  <button
                    type="button"
                    aria-label="關閉新增選單"
                    className="fixed inset-0 z-10 cursor-default"
                    onClick={() => setAddMenuOpen(false)}
                  />
                  <div className="absolute left-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
                    <DropItem
                      icon={<FilePlus2 size={16} />}
                      label="新增檔案"
                      onClick={() => {
                        setAddMenuOpen(false);
                        setCreateKind("file");
                        setCreateName("");
                        setCreateError(null);
                      }}
                    />
                    <DropItem
                      icon={<FolderPlus size={16} />}
                      label="新增資料夾"
                      onClick={() => {
                        setAddMenuOpen(false);
                        setCreateKind("folder");
                        setCreateName("");
                        setCreateError(null);
                      }}
                    />
                    <DropItem
                      icon={<Upload size={16} />}
                      label="上傳檔案"
                      onClick={() => {
                        setAddMenuOpen(false);
                        uploadRef.current?.click();
                      }}
                    />
                  </div>
                </>
              ) : null}
            </div>
            <HeaderAction
              label="選取"
              icon={<CheckSquare size={16} />}
              onClick={() => setSelectMode(true)}
            />
            <div className="relative">
              <button
                type="button"
                aria-label={`排序方式（目前：${SORT_LABELS[sortKey]}）`}
                aria-expanded={sortMenuOpen}
                onClick={() => setSortMenuOpen((v) => !v)}
                className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm text-[var(--text)]"
              >
                <ArrowDownWideNarrow size={16} />
                <span className="hidden sm:inline">{SORT_LABELS[sortKey]}</span>
              </button>
              {sortMenuOpen ? (
                <>
                  <button
                    type="button"
                    aria-label="關閉排序選單"
                    className="fixed inset-0 z-10 cursor-default"
                    onClick={() => setSortMenuOpen(false)}
                  />
                  <div className="absolute left-0 z-20 mt-1 w-40 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
                    {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                      <DropItem
                        key={k}
                        label={SORT_LABELS[k]}
                        active={k === sortKey}
                        onClick={() => {
                          setSortKey(k);
                          setSortMenuOpen(false);
                        }}
                      />
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            <span className="flex-1" />
            <HeaderAction
              label="操作記錄"
              icon={<ScrollText size={16} />}
              onClick={() => setShowLog(true)}
            />
          </div>
        )}

        <div className="flex items-center gap-2 px-3 pb-2">
          <Search size={15} className="shrink-0 text-[var(--dim)]" />
          <input
            aria-label="在目前資料夾中篩選"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="篩選這個資料夾…"
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text)] outline-none"
          />
          {filter ? (
            <button
              type="button"
              aria-label="清除篩選"
              onClick={() => setFilter("")}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--dim)]"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </header>

      <input
        ref={uploadRef}
        type="file"
        aria-label="選擇要上傳的檔案"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) uploadMut.mutate(f);
          e.target.value = "";
        }}
      />

      {/* Error banner */}
      {error ? (
        <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--danger)]">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            aria-label="關閉錯誤訊息"
            onClick={() => setError(null)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* Restore banner */}
      {lastTrash ? (
        <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)]">
          <span className="min-w-0 flex-1">
            已刪除 {lastTrash.length} 項（移到回收筒）
          </span>
          <button
            type="button"
            onClick={() => restoreMut.mutate(lastTrash)}
            disabled={restoreMut.isPending}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-[var(--accent)]"
          >
            <RotateCcw size={14} />
            還原
          </button>
          <button
            type="button"
            aria-label="關閉還原提示"
            onClick={() => setLastTrash(null)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--dim)]"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* Listing */}
      <main className="pb-10">
        {dir.isPending ? (
          <p className="px-4 py-12 text-center text-sm text-[var(--dim)]">
            載入中…
          </p>
        ) : dir.error ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-[var(--danger)]">
              {dir.error instanceof Error ? dir.error.message : "讀取資料夾失敗"}
            </p>
            <button
              type="button"
              onClick={() => dir.refetch()}
              className="mt-3 rounded-lg bg-[var(--surface-alt)] px-4 py-2 text-sm text-[var(--text)]"
            >
              重試
            </button>
          </div>
        ) : entries.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-[var(--dim)]">
            {filter ? "沒有符合篩選的項目" : "這個資料夾是空的"}
          </p>
        ) : (
          <ul>
            {entries.map((entry) => {
              const isSel = selected.has(entry.name);
              return (
                <li
                  key={entry.name}
                  className={`relative flex items-center border-b border-[var(--border)] ${
                    isSel ? "bg-[var(--accent-soft)]" : ""
                  }`}
                >
                  {selectMode ? (
                    <label className="flex h-12 w-11 shrink-0 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        aria-label={`選取 ${entry.name}`}
                        checked={isSel}
                        onChange={() => toggleSelect(entry.name)}
                        className="h-5 w-5 accent-[var(--accent)]"
                      />
                    </label>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => openEntry(entry)}
                    className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-2 text-left"
                    style={{ paddingLeft: selectMode ? 0 : 16 }}
                  >
                    <span className="shrink-0">{entryIcon(entry)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[15px] text-[var(--text)]">
                        {entry.name}
                      </span>
                      <span className="block font-mono text-xs text-[var(--dim)]">
                        {entry.type === "folder"
                          ? entry.childCount > 0
                            ? `${entry.childCount} 項`
                            : "空資料夾"
                          : formatSize(entry.size)}
                        {" · "}
                        {formatTime(entry.mtime)}
                      </span>
                    </span>
                    {entry.type === "folder" && !selectMode ? (
                      <ChevronRight size={16} className="shrink-0 text-[var(--dim)]" />
                    ) : null}
                  </button>
                  {!selectMode ? (
                    <button
                      type="button"
                      aria-label={`${entry.name} 的更多操作`}
                      onClick={() =>
                        setMenuFor(menuFor === entry.name ? null : entry.name)
                      }
                      className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--dim)]"
                    >
                      <MoreHorizontal size={18} />
                    </button>
                  ) : null}

                  {menuFor === entry.name ? (
                    <>
                      <button
                        type="button"
                        aria-label="關閉操作選單"
                        className="fixed inset-0 z-10 cursor-default"
                        onClick={() => setMenuFor(null)}
                      />
                      <div className="absolute right-2 top-11 z-20 w-48 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg">
                        {entry.type === "file" && isTextName(entry.name) ? (
                          <DropItem
                            icon={<Pencil size={16} />}
                            label="編輯"
                            onClick={() => {
                              setMenuFor(null);
                              setOpen({
                                path: joinPath(currentPath, entry.name),
                                mode: "edit",
                              });
                            }}
                          />
                        ) : null}
                        <DropItem
                          icon={<Pencil size={16} />}
                          label="重新命名"
                          onClick={() => {
                            setMenuFor(null);
                            setRenameTarget(entry.name);
                            setRenameName(entry.name);
                            setRenameError(null);
                          }}
                        />
                        <DropItem
                          icon={<Move size={16} />}
                          label="移動到…"
                          onClick={() => startMove("move", [entry.name])}
                        />
                        <DropItem
                          icon={<Copy size={16} />}
                          label="複製到…"
                          onClick={() => startMove("copy", [entry.name])}
                        />
                        {entry.type === "file" && isTextName(entry.name) ? (
                          <DropItem
                            icon={<ListChecks size={16} />}
                            label="驗證內容"
                            onClick={() => {
                              setMenuFor(null);
                              validateMut.mutate(entry.name);
                            }}
                          />
                        ) : null}
                        <DropItem
                          icon={<Trash2 size={16} />}
                          label="刪除"
                          danger
                          onClick={() => {
                            setMenuFor(null);
                            setDeleteTargets([joinPath(currentPath, entry.name)]);
                          }}
                        />
                      </div>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {/* Create modal */}
      {createKind ? (
        <Modal title={createKind === "folder" ? "新增資料夾" : "新增檔案"}>
          <label
            htmlFor="create-name"
            className="text-sm font-medium text-[var(--text)]"
          >
            名稱
          </label>
          <input
            id="create-name"
            aria-label="新項目名稱"
            {...FIELDS.createEntry.name}
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              if (!createName.trim()) {
                setCreateError("名稱不可空白");
                return;
              }
              createMut.mutate();
            }}
            placeholder={createKind === "folder" ? "資料夾名稱" : "例如 notes.md"}
            autoFocus
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono text-base text-[var(--text)] outline-none"
          />
          {createError ? (
            <p className="mt-2 text-sm text-[var(--danger)]">{createError}</p>
          ) : null}
          <ModalActions
            confirmLabel="建立"
            confirmDisabled={!createName.trim() || createMut.isPending}
            onConfirm={() => createMut.mutate()}
            onCancel={() => setCreateKind(null)}
          />
        </Modal>
      ) : null}

      {/* Rename modal */}
      {renameTarget ? (
        <Modal title="重新命名">
          <label
            htmlFor="rename-name"
            className="text-sm font-medium text-[var(--text)]"
          >
            新名稱
          </label>
          <input
            id="rename-name"
            aria-label="新名稱"
            {...FIELDS.renameEntry.newName}
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              if (!renameName.trim()) {
                setRenameError("名稱不可空白");
                return;
              }
              renameMut.mutate();
            }}
            autoFocus
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-mono text-base text-[var(--text)] outline-none"
          />
          {renameError ? (
            <p className="mt-2 text-sm text-[var(--danger)]">{renameError}</p>
          ) : null}
          <ModalActions
            confirmLabel="改名"
            confirmDisabled={!renameName.trim() || renameMut.isPending}
            onConfirm={() => renameMut.mutate()}
            onCancel={() => setRenameTarget(null)}
          />
        </Modal>
      ) : null}

      {/* Move / copy destination picker */}
      {moveMode ? (
        <div className="fixed inset-0 z-40 flex flex-col bg-[var(--bg)]">
          <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface)] px-2 pt-safe">
            <button
              type="button"
              aria-label="取消移動或複製"
              onClick={() => setMoveMode(null)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text)]"
            >
              <X size={20} />
            </button>
            <h2 className="flex-1 text-base font-semibold text-[var(--text)]">
              {moveMode === "move" ? "移動" : "複製"} {moveTargets.length} 項到…
            </h2>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {folders.isPending ? (
              <p className="px-4 py-10 text-center text-sm text-[var(--dim)]">
                載入資料夾中…
              </p>
            ) : folders.error ? (
              <p className="px-4 py-10 text-center text-sm text-[var(--danger)]">
                讀取資料夾失敗
              </p>
            ) : (
              <ul>
                {(folders.data?.folders ?? []).map((f) => (
                  <li key={f || "(root)"} className="border-b border-[var(--border)]">
                    <button
                      type="button"
                      disabled={moveMut.isPending}
                      onClick={() => moveMut.mutate(f)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-50"
                    >
                      <Folder
                        size={20}
                        className="shrink-0 text-[var(--accent)]"
                        fill="var(--accent-soft)"
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-sm text-[var(--text)]">
                        {f === "" ? "主目錄" : f}
                      </span>
                      {f === currentPath ? (
                        <span className="shrink-0 text-xs text-[var(--dim)]">
                          目前位置
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {/* Delete confirm */}
      {deleteTargets ? (
        <Modal title="刪除這些項目？">
          <p className="text-sm text-[var(--dim)]">
            {deleteTargets.length} 項會移到回收筒，刪除後可以從畫面上的提示列還原：
          </p>
          <ul className="mt-2 max-h-40 overflow-y-auto">
            {deleteTargets.map((p) => (
              <li key={p} className="truncate py-0.5 font-mono text-sm text-[var(--text)]">
                {baseName(p)}
              </li>
            ))}
          </ul>
          <ModalActions
            confirmLabel="刪除"
            danger
            confirmDisabled={deleteMut.isPending}
            onConfirm={() => deleteMut.mutate(deleteTargets)}
            onCancel={() => setDeleteTargets(null)}
          />
        </Modal>
      ) : null}

      {/* Validation result */}
      {validateResult ? (
        <Modal title={`驗證：${validateResult.name}`}>
          {validateResult.result.issues.length === 0 ? (
            <p className="text-sm text-[var(--ok)]">驗證通過，沒有問題。</p>
          ) : (
            <>
              <p className="text-sm text-[var(--text)]">
                {validateResult.result.issues.length} 個問題（
                {validateResult.result.errors} 錯誤、
                {validateResult.result.warnings} 警告）
              </p>
              <ul className="mt-2 max-h-56 overflow-y-auto">
                {validateResult.result.issues.map((issue, i) => (
                  <li key={i} className="py-1 font-mono text-xs text-[var(--text)]">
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
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => setValidateResult(null)}
              className="h-10 rounded-xl bg-[var(--accent)] px-5 text-sm font-medium text-white"
            >
              關閉
            </button>
          </div>
        </Modal>
      ) : null}

      {/* File open: preview or editor */}
      {open && fileData.data && fileData.data.kind === "text" && open.mode === "edit" ? (
        <Editor
          path={open.path}
          initialContent={fileData.data.content ?? ""}
          onClose={() => setOpen(null)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ["file", open.path] });
            invalidateDir();
          }}
        />
      ) : open ? (
        fileData.isPending ? (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-[var(--bg)]">
            <p className="text-sm text-[var(--dim)]">載入中…</p>
          </div>
        ) : fileData.error ? (
          <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[var(--bg)] px-6">
            <p className="text-center text-sm text-[var(--danger)]">
              {fileData.error instanceof Error
                ? fileData.error.message
                : "讀取檔案失敗"}
            </p>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="mt-4 rounded-lg bg-[var(--surface-alt)] px-4 py-2 text-sm text-[var(--text)]"
            >
              返回
            </button>
          </div>
        ) : fileData.data ? (
          <Preview
            path={open.path}
            data={fileData.data}
            onBack={() => setOpen(null)}
            onEdit={() => setOpen({ path: open.path, mode: "edit" })}
          />
        ) : null
      ) : null}

      {showLog ? <LogPanel onClose={() => setShowLog(false)} /> : null}
    </div>
  );
}

function HeaderAction({
  label,
  icon,
  onClick,
  disabled,
  danger,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm disabled:opacity-40 ${
        danger ? "text-[var(--danger)]" : "text-[var(--text)]"
      }`}
    >
      {icon}
      <span className="hidden min-[420px]:inline">{label}</span>
    </button>
  );
}

function DropItem({
  icon,
  label,
  onClick,
  danger,
  active,
}: {
  icon?: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm ${
        danger
          ? "text-[var(--danger)]"
          : active
            ? "font-medium text-[var(--accent)]"
            : "text-[var(--text)]"
      }`}
    >
      {icon ? <span className={danger ? "" : "text-[var(--dim)]"}>{icon}</span> : null}
      {label}
    </button>
  );
}

function Modal({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-6">
      <div className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl">
        <h2 className="mb-3 text-base font-semibold text-[var(--text)]">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function ModalActions({
  confirmLabel,
  onConfirm,
  onCancel,
  confirmDisabled,
  danger,
}: {
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmDisabled?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="mt-5 flex gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="h-11 flex-1 rounded-xl bg-[var(--surface-alt)] text-sm font-medium text-[var(--text)]"
      >
        取消
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={confirmDisabled}
        className={`h-11 flex-1 rounded-xl text-sm font-medium text-white disabled:opacity-40 ${
          danger ? "bg-[var(--danger)]" : "bg-[var(--accent)]"
        }`}
      >
        {confirmLabel}
      </button>
    </div>
  );
}
