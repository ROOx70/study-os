import { z } from "zod";
import { AppError } from "../../lib/errors";

const tags = ["p", "div", "br", "b", "strong", "i", "em", "u", "h1", "h2", "h3", "ul", "ol", "li", "blockquote", "pre", "code", "a"] as const;
export type Part = string | { tag: typeof tags[number]; href?: string; children: Part[] };
const element = z.object({
  tag: z.enum(tags),
  href: z.string().max(2048).regex(/^https?:\/\/[^\s]+$/i).optional(),
  children: z.array(z.unknown()),
}).strict();

export function parseDocument(body: unknown[]) {
  let count = 0;
  const text: string[] = [];
  function visit(value: unknown, depth: number): Part {
    if (++count > 4000 || depth > 20) throw new AppError(400, "NOTE_LIMIT", "笔记格式过于复杂，请拆分成多篇。");
    if (typeof value === "string") {
      text.push(value);
      return value;
    }
    const node = element.safeParse(value);
    if (!node.success || (node.data.tag === "a") !== Boolean(node.data.href)) {
      throw new AppError(400, "NOTE_FORMAT", "笔记格式或链接无效。");
    }
    const children = node.data.children.map(child => visit(child, depth + 1));
    if (["p", "div", "br", "li", "pre", "blockquote", "h1", "h2", "h3"].includes(node.data.tag)) text.push("\n");
    return { ...node.data, children };
  }
  return { body: body.map(item => visit(item, 0)), plainText: text.join("") };
}
