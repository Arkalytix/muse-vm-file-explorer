// Shared helpers: path math, formatting, file-kind detection, downloads,
// and a small escape-first Markdown renderer (raw HTML in a file is shown
// as text, never injected).

export type Entry = {
  name: string;
  type: "file" | "folder";
  size: number;
  childCount: number;
  mtime: string;
};

export type FileData = {
  kind: "text" | "image" | "pdf" | "binary";
  content: string | null;
  dataBase64: string | null;
  mime: string;
  size: number;
  mtime: string;
};

export type LintIssue = {
  line: number;
  severity: "error" | "warning" | "info";
  rule: string;
  message: string;
};

export function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

export function parentPath(p: string): string {
  const idx = p.lastIndexOf("/");
  return idx >= 0 ? p.slice(0, idx) : "";
}

export function baseName(p: string): string {
  const idx = p.lastIndexOf("/");
  return idx >= 0 ? p.slice(idx + 1) : p;
}

export function extOf(name: string): string {
  const m = name.match(/\.([a-z0-9]+)$/i);
  return m && m[1] ? m[1].toLowerCase() : "";
}

export function isMarkdownName(name: string): boolean {
  const e = extOf(name);
  return e === "md" || e === "markdown";
}

const TEXT_EXTS = new Set([
  "md", "markdown", "txt", "text", "json", "jsonc", "js", "mjs", "cjs", "ts",
  "tsx", "jsx", "html", "htm", "css", "scss", "csv", "tsv", "xml", "svg",
  "yml", "yaml", "toml", "ini", "cfg", "sh", "bash", "zsh", "log", "py", "rb",
  "go", "rs", "java", "c", "h", "cpp", "sql", "gitignore", "env", "lock",
]);

export function isTextName(name: string): boolean {
  return TEXT_EXTS.has(extOf(name));
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (sameDay) return `今天 ${hh}:${mm}`;
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return y === now.getFullYear()
    ? `${mo}/${da} ${hh}:${mm}`
    : `${y}/${mo}/${da}`;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function downloadBase64(name: string, b64: string, mime: string): void {
  const bytes = base64ToBytes(b64);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: mime || "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function downloadText(name: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("讀取檔案失敗"));
        return;
      }
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("讀取檔案失敗"));
    reader.readAsDataURL(file);
  });
}

/* ── Markdown rendering (escape-first; raw HTML is neutralised) ── */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inlineMd(s: string): string {
  let out = escapeHtml(s);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  out = out.replace(
    /\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
  );
  return out;
}

export function renderMarkdown(src: string): string {
  const lines = src.split("\n");
  const html: string[] = [];
  let i = 0;
  let listOpen: "ul" | "ol" | null = null;
  const closeList = () => {
    if (listOpen) {
      html.push(`</${listOpen}>`);
      listOpen = null;
    }
  };

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const line = raw.replace(/\r$/, "");

    const fence = /^```(\w*)\s*$/.exec(line.trim());
    if (fence) {
      closeList();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test((lines[i] ?? "").trim())) {
        buf.push(lines[i] ?? "");
        i++;
      }
      i++; // closing fence (or EOF)
      html.push(`<pre><code>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    if (line.trim().length === 0) {
      closeList();
      i++;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading && heading[1] && heading[2] != null) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${inlineMd(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      closeList();
      html.push("<hr/>");
      i++;
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote && quote[1] != null) {
      closeList();
      const buf: string[] = [quote[1]];
      i++;
      while (i < lines.length) {
        const q = /^>\s?(.*)$/.exec((lines[i] ?? "").replace(/\r$/, ""));
        if (!q || q[1] == null) break;
        buf.push(q[1]);
        i++;
      }
      html.push(
        `<blockquote>${buf.map((b) => `<p>${inlineMd(b)}</p>`).join("")}</blockquote>`,
      );
      continue;
    }

    // Table: header row followed by a --- separator row.
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:|-]+\|?\s*$/.test((lines[i + 1] ?? "").replace(/\r$/, "")) &&
      (lines[i + 1] ?? "").includes("-")
    ) {
      closeList();
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const head = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").includes("|")) {
        rows.push(splitRow((lines[i] ?? "").replace(/\r$/, "")));
        i++;
      }
      html.push(
        `<table><thead><tr>${head
          .map((c) => `<th>${inlineMd(c)}</th>`)
          .join("")}</tr></thead><tbody>${rows
          .map(
            (r) =>
              `<tr>${r.map((c) => `<td>${inlineMd(c)}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody></table>`,
      );
      continue;
    }

    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul && ul[1] != null) {
      if (listOpen !== "ul") {
        closeList();
        html.push("<ul>");
        listOpen = "ul";
      }
      const task = /^\[([ xX])\]\s+(.*)$/.exec(ul[1]);
      if (task && task[2] != null) {
        const checked = task[1] !== " " ? " checked" : "";
        html.push(
          `<li class="task"><input type="checkbox" disabled${checked}/> ${inlineMd(task[2])}</li>`,
        );
      } else {
        html.push(`<li>${inlineMd(ul[1])}</li>`);
      }
      i++;
      continue;
    }
    if (ol && ol[1] != null) {
      if (listOpen !== "ol") {
        closeList();
        html.push("<ol>");
        listOpen = "ol";
      }
      html.push(`<li>${inlineMd(ol[1])}</li>`);
      i++;
      continue;
    }

    closeList();
    html.push(`<p>${inlineMd(line)}</p>`);
    i++;
  }
  closeList();
  return html.join("\n");
}
