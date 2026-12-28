import { isGuest, promptGuestLogin } from "../../lib/guest";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { library, type Book, type Note, type Part } from "../../lib/library-api";
import { useNoteAutosave } from "./useNoteAutosave";

const tags = new Set("p div br b strong i em u h1 h2 h3 ul ol li blockquote pre code a".split(" "));
const formats = [
  ["粗体", "bold"], ["斜体", "italic"], ["下划线", "underline"], ["标题", "formatBlock", "h2"],
  ["正文", "formatBlock", "p"], ["有序列表", "insertOrderedList"], ["无序列表", "insertUnorderedList"],
  ["引用", "formatBlock", "blockquote"], ["代码块", "formatBlock", "pre"], ["链接", "createLink"],
];

function encode(element: Node): Part[] {
  const parts: Part[] = [];
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) { parts.push(node.textContent ?? ""); continue; }
    if (!(node instanceof HTMLElement)) continue;
    const tag = node.tagName.toLowerCase();
    const children = encode(node);
    const href = tag === "a" ? node.getAttribute("href") : null;
    if (!tags.has(tag) || (tag === "a" && !/^https?:\/\//i.test(href ?? ""))) parts.push(...children);
    else parts.push({ tag, children, ...(href ? { href } : {}) });
  }
  return parts;
}

function render(parts: Part[], parent: Node) {
  for (const part of parts) {
    if (typeof part === "string") { parent.appendChild(document.createTextNode(part)); continue; }
    if (!tags.has(part.tag)) continue;
    const child = document.createElement(part.tag);
    if (part.tag === "a" && part.href && /^https?:\/\//i.test(part.href)) child.setAttribute("href", part.href);
    render(part.children, child);
    parent.appendChild(child);
  }
}

export default function NoteEditor({ id, userId, onSaved }: { id: string; userId: string; onSaved: () => void }) {
  const [note, setNote] = useState<Note>();
  const [error, setError] = useState("");
  useEffect(() => {
    let valid = true;
    library.note(id).then(value => { if (valid) setNote(value); }).catch(e => setError(e.message));
    return () => { valid = false; };
  }, [id]);
  if (!note) return <p role="status">{error || "正在打开笔记…"}</p>;
  return <Editor note={note} userId={userId} onSaved={onSaved} />;
}

function Editor({ note, userId, onSaved }: { note: Note; userId: string; onSaved: () => void }) {
  const editor = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { initial, update, flush, status, conflict, saveCopy } = useNoteAutosave(note, userId, onSaved);
  const [title, setTitle] = useState(initial.title);
  const [bookId, setBookId] = useState(initial.notebookId);
  const [books, setBooks] = useState<Book[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const area = editor.current!;
    area.replaceChildren();
    render(initial.body, area);
    let valid = true;
    async function loadBooks() {
      let page = 1;
      const list: Book[] = [];
      for (;;) {
        const response = await library.books("page=" + page++);
        if (!valid) return;
        list.push(...response.items);
        if (!response.more) break;
      }
      setBooks(list);
    }
    loadBooks().catch(e => setError(e.message));
    return () => { valid = false; };
  }, [initial]);

  function save(nextTitle = title, notebookId = bookId) {
    if (isGuest()) return promptGuestLogin("登录或注册后可编辑和保存笔记。");
    update({ title: nextTitle, notebookId, body: encode(editor.current!) });
  }
  function format(command: string, value?: string) {
    if (isGuest()) return promptGuestLogin("登录或注册后可编辑和保存笔记。");
    if (command === "createLink") {
      value = prompt("输入链接地址（https:// 或 http://）")?.trim();
      if (!value || !/^https?:\/\/[^\s]+$/i.test(value)) return;
    }
    editor.current?.focus();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(command, false, value);
    save();
  }

  return <article className="min-w-0">
    <input className="w-full font-serif text-2xl" placeholder="无标题" aria-label="笔记标题" maxLength={120}
      value={title} readOnly={isGuest()} onClick={() => { if (isGuest()) promptGuestLogin(); }}
      onChange={e => { setTitle(e.target.value); save(e.target.value); }} />
    <div className="shelf-tools">
      <select aria-label="移动到笔记本" value={bookId} onChange={e => {
        setBookId(e.target.value);
        save(title, e.target.value);
      }}>{books.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}</select>
      <button type="button" role="status" onClick={() => void flush()}>{status}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {conflict && <div className="text-clay">
      <p>服务器已有更新。另存草稿后可重新打开原笔记。</p>
      <button onClick={async () => {
        try {
          const copy = await saveCopy();
          if (copy) navigate("/app/library/" + copy.notebookId + "/" + copy.id);
        } catch (e) { setError(e instanceof Error ? e.message : "另存失败"); }
      }}>另存为新笔记</button>
    </div>}
    <div className="note-toolbar" role="toolbar" aria-label="正文格式">
      {formats.map(([label, command, value]) => <button key={label} type="button" onMouseDown={e => e.preventDefault()}
        onClick={() => format(command!, value)}>{label}</button>)}
    </div>
    <div ref={editor} className="note-body" contentEditable={!isGuest()} onClick={() => {
      if (isGuest()) promptGuestLogin("登录或注册后可编辑和保存笔记。");
    }} role="textbox" aria-label="笔记正文" aria-multiline
      onInput={() => save()} onBlur={() => void flush()}
      onPaste={e => {
        e.preventDefault();
        document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }} onDrop={e => e.preventDefault()} />
  </article>;
}
