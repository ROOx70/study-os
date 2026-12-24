import { Fragment, type ReactNode } from "react";
import { cn } from "../../../lib/cn";
import { safeHttpUrl } from "./ai-shared";

/**
 * Small, dependency-free Markdown renderer for model answers.
 *
 * It intentionally does not support raw HTML: everything is emitted as React
 * text/elements, so model output cannot inject markup or scripts. Supported:
 * GFM tables, headings, bold/italic/strikethrough, inline code, fenced code,
 * ordered/unordered lists, blockquotes, horizontal rules, Markdown links and
 * bare http(s) URLs. Single line breaks inside a paragraph are preserved as
 * <br> because LLM answers commonly use them for step-by-step formatting.
 */

type TableAlignment = "left" | "center" | "right" | null;

const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/;
const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)?.*$/;
const LIST_RE = /^([ \t]*)([-+*]|\d+[.)])\s+(.*)$/;

function expandLeadingTabs(value: string): string {
  return value.replace(/\t/g, "    ");
}

function readFenceStart(line: string): { marker: string; length: number; language: string } | null {
  const match = FENCE_RE.exec(line);
  if (!match) return null;
  const marker = match[1]!;
  return { marker: marker[0]!, length: marker.length, language: (match[2] ?? "").trim().slice(0, 30) };
}

function isFenceClose(line: string, fence: { marker: string; length: number }): boolean {
  const pattern = new RegExp(`^\\s{0,3}${fence.marker === "`" ? "`" : "~"}{${fence.length},}\\s*$`);
  return pattern.test(line);
}

function readListItem(line: string): { indent: number; marker: string; ordered: boolean; text: string } | null {
  if (HR_RE.test(line)) return null;
  const match = LIST_RE.exec(line);
  if (!match) return null;
  return {
    indent: expandLeadingTabs(match[1]!).length,
    marker: match[2]!,
    ordered: /^\d/.test(match[2]!),
    text: match[3]!,
  };
}

/** Split a pipe-table row while ignoring pipes inside inline code or escaped as `\|`. */
function splitTableRow(line: string): string[] | null {
  const source = line.trim();
  if (!source.includes("|")) return null;
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]!;
    if (character === "\\" && source[index + 1] === "|") {
      current += "|";
      index += 1;
      continue;
    }
    if (character === "`") inCode = !inCode;
    if (character === "|" && !inCode) {
      cells.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  cells.push(current);
  if (source.startsWith("|")) cells.shift();
  if (source.endsWith("|")) cells.pop();
  return cells.map((cell) => cell.trim());
}

function isTableDelimiter(line: string): boolean {
  const cells = splitTableRow(line);
  return Boolean(cells?.length) && cells!.every((cell) => /^:?-+:?$/.test(cell.replace(/\s+/g, "")));
}

function isTableStart(lines: string[], index: number): boolean {
  const header = splitTableRow(lines[index] ?? "");
  if (!header || header.length === 0) return false;
  const delimiter = splitTableRow(lines[index + 1] ?? "");
  return Boolean(delimiter?.length) && isTableDelimiter(lines[index + 1] ?? "");
}

function tableAlignment(cell: string): TableAlignment {
  const value = cell.replace(/\s+/g, "");
  const left = value.startsWith(":");
  const right = value.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return null;
}

function startsBlock(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  return (
    !line.trim() ||
    HEADING_RE.test(line) ||
    readFenceStart(line) !== null ||
    /^\s{0,3}>/.test(line) ||
    HR_RE.test(line) ||
    readListItem(line) !== null ||
    isTableStart(lines, index)
  );
}

function linkClassName() {
  return "font-medium text-accent underline decoration-accent/35 underline-offset-2 transition-colors hover:text-accent-strong [overflow-wrap:anywhere]";
}

function pushInline(out: ReactNode[], node: ReactNode, prefix: string, counter: number) {
  out.push(<Fragment key={`${prefix}-${counter}`}>{node}</Fragment>);
}

function readMarkdownLink(text: string, index: number): { label: string; href: string; next: number } | null {
  if (text[index] !== "[") return null;
  const closing = text.indexOf("]", index + 1);
  if (closing <= index + 1 || text[closing + 1] !== "(") return null;
  let depth = 1;
  let cursor = closing + 2;
  for (; cursor < text.length; cursor += 1) {
    const character = text[cursor];
    if (character === "\\") { cursor += 1; continue; }
    if (character === "(") depth += 1;
    if (character === ")") {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  if (depth !== 0) return null;
  const rawTarget = text.slice(closing + 2, cursor).trim();
  const target = rawTarget.startsWith("<") && rawTarget.includes(">")
    ? rawTarget.slice(1, rawTarget.indexOf(">"))
    : rawTarget.split(/\s+/)[0] ?? "";
  const href = safeHttpUrl(target.replaceAll("&amp;", "&"));
  if (!href) return null;
  return { label: text.slice(index + 1, closing), href, next: cursor + 1 };
}

function findEmphasisClose(text: string, start: number, marker: "*" | "_"): number {
  for (let index = start + 1; index < text.length; index += 1) {
    const character = text[index]!;
    if (character === "\\") { index += 1; continue; }
    if (character !== marker) continue;
    if (text[index - 1] === undefined || /\s/.test(text[index - 1]!)) continue;
    if (marker === "_" && /[A-Za-z0-9]/.test(text[index + 1] ?? "")) continue;
    if (marker === "*" && text[index + 1] === "*") continue;
    if (index > start + 1) return index;
  }
  return -1;
}

function renderInline(text: string, prefix = "inline"): ReactNode[] {
  const out: ReactNode[] = [];
  let buffer = "";
  let counter = 0;
  let index = 0;
  const flush = () => {
    if (buffer) {
      out.push(buffer);
      buffer = "";
    }
  };
  const emit = (node: ReactNode) => {
    flush();
    pushInline(out, node, prefix, counter);
    counter += 1;
  };
  while (index < text.length) {
    const character = text[index]!;
    if (character === "\n") { emit(<br />); index += 1; continue; }
    if (character === "\\" && text[index + 1] && /[\\`*_{}\[\]()#+\-.!|~>]/.test(text[index + 1]!)) {
      buffer += text[index + 1];
      index += 2;
      continue;
    }

    if (character === "`") {
      const ticks = /^`+/.exec(text.slice(index))![0];
      const close = text.indexOf(ticks, index + ticks.length);
      if (close > index + ticks.length) {
        emit(<code className="rounded-[5px] bg-paper px-1.5 py-0.5 font-mono text-[0.78em] text-ink [overflow-wrap:anywhere]">{text.slice(index + ticks.length, close)}</code>);
        index = close + ticks.length;
        continue;
      }
      buffer += ticks;
      index += ticks.length;
      continue;
    }

    if (character === "[") {
      const link = readMarkdownLink(text, index);
      if (link) {
        emit(
          <a href={link.href} target="_blank" rel="noopener noreferrer" className={linkClassName()}>
            {renderInline(link.label, `${prefix}-link-${counter}`)}
          </a>,
        );
        index = link.next;
        continue;
      }
    }

    if (character === "<") {
      const auto = /^<(https?:\/\/[^\s<>]+)>/.exec(text.slice(index));
      const href = auto ? safeHttpUrl(auto[1]!) : null;
      if (auto && href) {
        emit(<a href={href} target="_blank" rel="noopener noreferrer" className={linkClassName()}>{auto[1]}</a>);
        index += auto[0].length;
        continue;
      }
    }

    if (text.startsWith("**", index) || text.startsWith("__", index)) {
      const delimiter = text.slice(index, index + 2);
      if (character === "_" && index > 0 && /[A-Za-z0-9]/.test(text[index - 1]!)) {
        buffer += delimiter;
        index += 2;
        continue;
      }
      const close = text.indexOf(delimiter, index + 2);
      if (close > index + 2 && text.slice(index + 2, close).trim()) {
        emit(<strong className="font-semibold text-ink">{renderInline(text.slice(index + 2, close), `${prefix}-strong-${counter}`)}</strong>);
        index = close + 2;
        continue;
      }
      buffer += delimiter;
      index += 2;
      continue;
    }

    if (text.startsWith("~~", index)) {
      const close = text.indexOf("~~", index + 2);
      if (close > index + 2 && text.slice(index + 2, close).trim()) {
        emit(<del className="text-muted decoration-clay/70">{renderInline(text.slice(index + 2, close), `${prefix}-del-${counter}`)}</del>);
        index = close + 2;
        continue;
      }
      buffer += "~~";
      index += 2;
      continue;
    }

    if (character === "*" || character === "_") {
      const previous = text[index - 1] ?? "";
      const next = text[index + 1] ?? "";
      const canOpen = next && !/\s/.test(next) && (character !== "_" || !/[A-Za-z0-9]/.test(previous));
      if (canOpen) {
        const close = findEmphasisClose(text, index, character);
        if (close > index + 1) {
          emit(<em className="italic">{renderInline(text.slice(index + 1, close), `${prefix}-em-${counter}`)}</em>);
          index = close + 1;
          continue;
        }
      }
    }

    if (character === "h" && /^https?:\/\//.test(text.slice(index)) && !/[A-Za-z0-9_@]/.test(text[index - 1] ?? "")) {
      const match = /^https?:\/\/[^\s<>]+/.exec(text.slice(index));
      if (match) {
        let url = match[0];
        while (/[.,;:!?)\]}]$/.test(url)) url = url.slice(0, -1);
        const href = safeHttpUrl(url);
        if (href && url.length > 8) {
          emit(<a href={href} target="_blank" rel="noopener noreferrer" className={linkClassName()}>{url}</a>);
          index += url.length;
          continue;
        }
      }
    }

    buffer += character;
    index += 1;
  }
  flush();
  return out;
}

const PARAGRAPH_CLASS = "my-2 whitespace-normal break-words first:mt-0 last:mb-0 [overflow-wrap:anywhere]";
const HEADING_CLASS: Record<number, string> = {
  1: "mt-4 mb-2 font-serif text-[1.18rem] font-semibold leading-8 tracking-[-0.015em] text-ink first:mt-0",
  2: "mt-4 mb-2 font-serif text-[1.08rem] font-semibold leading-7 text-ink first:mt-0",
  3: "mt-3 mb-1.5 text-[0.94rem] font-semibold leading-7 text-ink first:mt-0",
  4: "mt-3 mb-1.5 text-[0.88rem] font-semibold leading-7 text-ink first:mt-0",
  5: "mt-2.5 mb-1 text-[0.86rem] font-semibold leading-7 text-ink first:mt-0",
  6: "mt-2.5 mb-1 text-[0.82rem] font-semibold leading-7 text-muted first:mt-0",
};

function renderTable(header: string[], delimiter: string[], rows: string[][], key: string): ReactNode {
  const alignments = header.map((_, index) => tableAlignment(delimiter[index] ?? ""));
  const alignmentStyle = (index: number) => (alignments[index] ? { textAlign: alignments[index] as "left" | "center" | "right" } : undefined);
  const cellPadding = "border-line/80 px-3 py-2 align-top";
  return (
    <div key={key} className="my-3 max-w-full overflow-x-auto rounded-[12px] border border-line bg-surface">
      <table className={cn("w-full border-collapse text-left text-[0.78rem] leading-6", header.length >= 3 && "min-w-[34rem]")} data-testid="ai-markdown-table">
        <thead className="bg-paper/80">
          <tr>
            {header.map((cell, index) => (
              <th key={index} scope="col" style={alignmentStyle(index)} className={cn(cellPadding, "border-b font-semibold text-ink")}>
                {renderInline(cell, `${key}-h-${index}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="odd:bg-surface even:bg-paper/30">
              {header.map((_, cellIndex) => (
                <td key={cellIndex} style={alignmentStyle(cellIndex)} className={cn(cellPadding, "text-ink-soft [overflow-wrap:anywhere]")}>
                  {renderInline(row[cellIndex] ?? "", `${key}-r-${rowIndex}-${cellIndex}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderBlocks(lines: string[], prefix = "block"): ReactNode[] {
  const out: ReactNode[] = [];
  let index = 0;
  let counter = 0;
  while (index < lines.length) {
    const line = lines[index]!;
    if (!line.trim()) { index += 1; continue; }
    const key = `${prefix}-${counter++}`;

    const fence = readFenceStart(line);
    if (fence) {
      const codeLines: string[] = [];
      let cursor = index + 1;
      let closed = false;
      for (; cursor < lines.length; cursor += 1) {
        if (isFenceClose(lines[cursor]!, fence)) { closed = true; break; }
        codeLines.push(lines[cursor]!);
      }
      out.push(
        <div key={key} className="my-3 max-w-full overflow-hidden rounded-[12px] border border-line bg-paper">
          {fence.language ? (
            <div className="border-b border-line px-3 py-1.5 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-muted">{fence.language}</div>
          ) : null}
          <pre className="max-w-full overflow-x-auto p-3 font-mono text-[0.76rem] leading-6 text-ink-soft"><code>{codeLines.join("\n")}</code></pre>
        </div>,
      );
      index = closed ? cursor + 1 : cursor;
      continue;
    }

    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      out.push(
        <p key={key} role="heading" aria-level={level} className={HEADING_CLASS[level] ?? HEADING_CLASS[4]}>
          {renderInline(heading[2]!, `${key}-title`)}
        </p>,
      );
      index += 1;
      continue;
    }

    if (HR_RE.test(line)) {
      out.push(<hr key={key} className="my-4 border-line" />);
      index += 1;
      continue;
    }

    if (isTableStart(lines, index)) {
      const header = splitTableRow(line)!;
      const delimiter = splitTableRow(lines[index + 1]!)!;
      const rows: string[][] = [];
      let cursor = index + 2;
      while (cursor < lines.length && lines[cursor]!.trim() && lines[cursor]!.includes("|")) {
        rows.push(splitTableRow(lines[cursor]!) ?? []);
        cursor += 1;
      }
      out.push(renderTable(header, delimiter, rows, key));
      index = cursor;
      continue;
    }

    if (/^\s{0,3}>/.test(line)) {
      const quoted: string[] = [];
      let cursor = index;
      while (cursor < lines.length && /^\s{0,3}>/.test(lines[cursor]!)) {
        quoted.push(lines[cursor]!.replace(/^\s{0,3}>\s?/, ""));
        cursor += 1;
      }
      out.push(
        <blockquote key={key} className="my-3 border-l-2 border-accent/60 bg-paper/60 px-3 py-2 text-ink-soft">
          {renderBlocks(quoted, `${key}-quote`)}
        </blockquote>,
      );
      index = cursor;
      continue;
    }

    const firstItem = readListItem(line);
    if (firstItem) {
      const baseIndent = firstItem.indent;
      const items: { indent: number; marker: string; ordered: boolean; text: string }[] = [];
      let cursor = index;
      while (cursor < lines.length) {
        const candidate = lines[cursor]!;
        if (!candidate.trim()) {
          let next = cursor + 1;
          while (next < lines.length && !lines[next]!.trim()) next += 1;
          const nextItem = next < lines.length ? readListItem(lines[next]!) : null;
          if (nextItem && nextItem.indent >= baseIndent) { cursor = next; continue; }
          break;
        }
        const item = readListItem(candidate);
        if (item) {
          if (item.indent < baseIndent) break;
          if (item.indent === baseIndent && items.length > 0 && item.ordered !== items[0]!.ordered) break;
          items.push(item);
          cursor += 1;
          continue;
        }
        if (/^\s+/.test(candidate) && items.length > 0) {
          items[items.length - 1]!.text += "\n" + candidate.trim();
          cursor += 1;
          continue;
        }
        break;
      }
      const levels = [...new Set(items.map((item) => item.indent))].sort((a, b) => a - b);
      out.push(
        <ul key={key} className="my-2 flex list-none flex-col gap-1.5 pl-0">
          {items.map((item, itemIndex) => {
            const depth = Math.max(0, levels.indexOf(item.indent));
            return (
              <li key={itemIndex} className="flex min-w-0 items-start gap-2" style={{ marginLeft: `${depth * 1.1}rem` }}>
                <span className="mt-0.5 shrink-0 font-mono text-[0.8rem] font-semibold leading-7 text-accent">{item.ordered ? item.marker : "•"}</span>
                <span className="min-w-0 flex-1">{renderInline(item.text, `${key}-item-${itemIndex}`)}</span>
              </li>
            );
          })}
        </ul>,
      );
      index = cursor;
      continue;
    }

    let cursor = index;
    const paragraph: string[] = [];
    while (cursor < lines.length && lines[cursor]!.trim()) {
      if (cursor > index && startsBlock(lines, cursor)) break;
      paragraph.push(lines[cursor]!);
      cursor += 1;
    }
    if (cursor === index) { paragraph.push(line); cursor += 1; }
    out.push(<p key={key} className={PARAGRAPH_CLASS}>{renderInline(paragraph.join("\n").trim(), `${key}-p`)}</p>);
    index = cursor;
  }
  return out;
}

export function MarkdownContent({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  return (
    <div className={cn("min-w-0 max-w-full break-words [overflow-wrap:anywhere]", className)} data-testid="ai-markdown">
      {renderBlocks(text.replace(/\r\n?/g, "\n").split("\n"))}
    </div>
  );
}
