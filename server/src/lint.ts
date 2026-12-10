// Lightweight content checks for text files: Markdown structure rules,
// JSON validity, and generic whitespace hygiene. Issues are line-addressed
// so the editor can show exactly where a problem is.

export type LintIssue = {
  line: number;
  severity: "error" | "warning" | "info";
  rule: string;
  message: string;
};

function extOf(name: string): string {
  const m = name.match(/\.([a-z0-9]+)$/i);
  return m && m[1] ? m[1].toLowerCase() : "";
}

export function lintContent(name: string, content: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const ext = extOf(name);
  const lines = content.split("\n");

  if (ext === "json") {
    try {
      JSON.parse(content);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const pos = /position (\d+)/.exec(message);
      let line = 1;
      if (pos && pos[1]) {
        const upto = content.slice(0, Number(pos[1]));
        line = upto.split("\n").length;
      }
      issues.push({
        line,
        severity: "error",
        rule: "json-parse",
        message: `JSON 格式錯誤：${message}`,
      });
    }
  }

  const isMd = ext === "md" || ext === "markdown";
  let inFence = false;
  let fenceStart = 0;
  let prevHeadingLevel = 0;
  let blankRun = 0;

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const line = raw.replace(/\r$/, "");

    if (/[ \t]+$/.test(line) && line.trim().length > 0) {
      issues.push({
        line: lineNo,
        severity: "info",
        rule: "trailing-space",
        message: "行尾有多餘空白",
      });
    }
    if (line.includes("\t") && isMd) {
      issues.push({
        line: lineNo,
        severity: "info",
        rule: "tab",
        message: "含有 Tab 字元",
      });
    }

    if (!isMd) return;

    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      if (inFence) fenceStart = lineNo;
      blankRun = 0;
      return;
    }
    if (inFence) return;

    const heading = /^(#{1,6})(\S)/.exec(line);
    if (heading) {
      issues.push({
        line: lineNo,
        severity: "warning",
        rule: "heading-space",
        message: "標題的 # 後面需要一個空格",
      });
    }
    const headingOk = /^(#{1,6})\s/.exec(line);
    if (headingOk && headingOk[1]) {
      const level = headingOk[1].length;
      if (prevHeadingLevel > 0 && level > prevHeadingLevel + 1) {
        issues.push({
          line: lineNo,
          severity: "warning",
          rule: "heading-jump",
          message: `標題層級從 ${prevHeadingLevel} 跳到 ${level}，建議逐級遞增`,
        });
      }
      prevHeadingLevel = level;
    }

    if (/\[[^\]]*\]\(\s*\)/.test(line)) {
      issues.push({
        line: lineNo,
        severity: "warning",
        rule: "empty-link",
        message: "連結的網址是空的",
      });
    }

    if (line.trim().length === 0) {
      blankRun++;
      if (blankRun === 3) {
        issues.push({
          line: lineNo,
          severity: "info",
          rule: "blank-lines",
          message: "連續三行以上空白",
        });
      }
    } else {
      blankRun = 0;
    }
  });

  if (isMd && inFence) {
    issues.push({
      line: fenceStart,
      severity: "error",
      rule: "unclosed-fence",
      message: "程式碼區塊沒有關閉（缺 ```）",
    });
  }

  return issues;
}
