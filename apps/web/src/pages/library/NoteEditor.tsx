import { isGuest, promptGuestLogin } from "../../lib/guest";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { library, type Book, type Note, type Part } from "../../lib/library-api";
import { useNoteAutosave } from "./useNoteAutosave";
import "./formula.css";

function formulaNode(latex: string) {
  const node = document.createElement("span");
  node.className = "note-formula";
  node.contentEditable = "false";
  node.dataset.formula = latex;
  node.setAttribute("aria-label", "编辑公式 " + latex);
  node.setAttribute("role", "button");
  node.tabIndex = 0;
  node.title = "点击编辑公式";
  node.textContent = latex;
  void import("./FormulaEditor").then(({ displayField }) => {
    if (node.isConnected) node.replaceChildren(displayField(latex));
  }).catch(() => { node.title = "公式加载失败，请刷新后重试"; });
  return node;
}

const tags = new Set("p div br b strong i em u h1 h2 h3 ul ol li blockquote pre code a".split(" "));
const formats = [
  ["粗体", "bold"], ["斜体", "italic"], ["下划线", "underline"], ["标题", "formatBlock", "h2"],
  ["正文", "formatBlock", "p"], ["有序列表", "insertOrderedList"], ["无序列表", "insertUnorderedList"],
  ["引用", "formatBlock", "blockquote"], ["代码块", "formatBlock", "pre"], ["链接", "createLink"],
];

const symbolGroups = [
  { name: "常用", items: ["±", "×", "÷", "≈", "≠", "≤", "≥", "√", "π", "∞", "²", "³", "°", "→", "∑", "∫"] },
  { name: "代数", items: ["−", "∓", "·", "∝", "≡", "∛", "∜", "⁰", "¹", "ⁿ", "₀", "₁", "₂", "ₙ", "½", "⅓", "¼", "√(x)", "x² + y² = r²"] },
  { name: "微积分", items: ["∂", "∇", "∆", "∫", "∬", "∮", "∑", "∏", "∞", "lim", "f′(x)", "dy/dx", "∫₀¹ f(x) dx"] },
  { name: "集合与逻辑", items: ["∈", "∉", "⊂", "⊆", "∪", "∩", "∅", "ℕ", "ℤ", "ℚ", "ℝ", "∀", "∃", "∧", "∨", "¬", "⇒", "⇔"] },
  { name: "希腊字母", items: ["α", "β", "γ", "δ", "ε", "θ", "λ", "μ", "π", "ρ", "σ", "φ", "ω", "Δ", "Σ", "Ω"] },
  { name: "几何", items: ["∠", "△", "⊥", "∥", "≅", "∼", "°", "′", "″", "sin θ", "cos θ", "tan θ", "a² + b² = c²"] },
];

function encode(element: Node): Part[] {
  const parts: Part[] = [];
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) { parts.push(node.textContent ?? ""); continue; }
    if (!(node instanceof HTMLElement)) continue;
    if (node.dataset.formula) {
      parts.push({ tag: "math", children: [node.dataset.formula] });
      continue;
    }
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
    if (part.tag === "math" && typeof part.children[0] === "string") {
      parent.appendChild(formulaNode(part.children[0]));
      continue;
    }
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
  const caret = useRef<Range | null>(null);
  const [showSymbols, setShowSymbols] = useState(false);
  const [formula, setFormula] = useState<HTMLElement | null>();
  const [FormulaEditor, setFormulaEditor] = useState<typeof import("./FormulaEditor").default>();
  const returnToNote = useRef(false);
  const [group, setGroup] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    function rememberSelection() {
      const selection = window.getSelection();
      if (!selection?.rangeCount || !editor.current) return;
      const range = selection.getRangeAt(0);
      if (editor.current.contains(range.commonAncestorContainer)) caret.current = range.cloneRange();
    }
    document.addEventListener("selectionchange", rememberSelection);
    return () => document.removeEventListener("selectionchange", rememberSelection);
  }, []);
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
  function noteRange() {
    const area = editor.current!;
    const range = caret.current && area.contains(caret.current.commonAncestorContainer)
      ? caret.current : document.createRange();
    if (range !== caret.current) {
      range.selectNodeContents(area);
      range.collapse(false);
    }
    return range;
  }

  function restoreSelection() {
    const selection = window.getSelection();
    if (!selection || !editor.current) return;
    const range = noteRange();
    editor.current.focus({ preventScroll: true });
    selection.removeAllRanges();
    selection.addRange(range);
    return range;
  }

  async function openFormula(node: HTMLElement | null) {
    if (isGuest()) return promptGuestLogin("登录或注册后可在笔记中插入公式。");
    try {
      const { default: EditorComponent } = await import("./FormulaEditor");
      setFormulaEditor(() => EditorComponent);
      setFormula(node);
    } catch {
      setError("公式编辑器加载失败，请检查网络后重试。");
    }
  }

  useEffect(() => {
    if (formula === undefined && returnToNote.current) {
      returnToNote.current = false;
      restoreSelection();
    }
  }, [formula]);

  function applyFormula(latex?: string) {
    const area = editor.current!;
    const range = noteRange();
    if (formula && area.contains(formula)) range.selectNode(formula);
    range.deleteContents();
    if (latex) {
      const node = formulaNode(latex);
      range.insertNode(node);
      range.setStartAfter(node);
    }
    range.collapse(true);
    caret.current = range;
    returnToNote.current = true;
    setFormula(undefined);
    save();
  }

  function insertSymbol(symbol: string) {
    if (isGuest()) return promptGuestLogin("登录或注册后可在笔记中插入公式符号。");
    const range = restoreSelection();
    const selection = window.getSelection();
    if (!range || !selection) return;
    // Native insertion preserves formatting and the editor's undo history.
    if (!document.execCommand("insertText", false, symbol)) {
      range.deleteContents();
      const text = document.createTextNode(symbol);
      range.insertNode(text);
      range.setStartAfter(text);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      save();
    }
    if (selection.rangeCount) caret.current = selection.getRangeAt(0).cloneRange();
    setRecent(previous => [symbol, ...previous.filter(item => item !== symbol)].slice(0, 6));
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

  return <article className="note-sheet min-w-0">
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
      <button type="button" className="formula-toggle" onMouseDown={event => event.preventDefault()}
        onClick={() => openFormula(null)}>∫ 插入公式</button>
      <button type="button" className="symbol-toggle" aria-expanded={showSymbols} aria-controls="note-symbols"
        onMouseDown={event => event.preventDefault()} onClick={() => setShowSymbols(value => !value)}>
        ∑ 公式符号
      </button>
    </div>
    {showSymbols && <section id="note-symbols" className="symbol-picker" aria-label="公式符号"
      onMouseDown={event => event.preventDefault()}>
      <div className="symbol-groups">
        {symbolGroups.map((item, index) => <button key={item.name} type="button" aria-pressed={group === index}
          onClick={() => setGroup(index)}>{item.name}</button>)}
      </div>
      {recent.length > 0 && <div className="symbol-row"><span>最近</span>
        {recent.map(symbol => <button type="button" key={symbol} onClick={() => insertSymbol(symbol)}>{symbol}</button>)}
      </div>}
      <div className="symbol-row">
        {symbolGroups[group]!.items.map(symbol => <button type="button" key={symbol}
          aria-label={"插入 " + symbol} onClick={() => insertSymbol(symbol)}>{symbol}</button>)}
      </div>
    </section>}
    {FormulaEditor && formula !== undefined && <FormulaEditor initial={formula?.dataset.formula ?? ""}
      onCancel={() => setFormula(undefined)} onApply={applyFormula}
      onDelete={formula ? () => applyFormula() : undefined} />}
    <div ref={editor} className="note-body" contentEditable={!isGuest()} onClick={event => {
      const node = (event.target as Element).closest<HTMLElement>(".note-formula");
      if (node) openFormula(node);
      else if (isGuest()) promptGuestLogin("登录或注册后可编辑和保存笔记。");
    }} onKeyDown={event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const node = (event.target as Element).closest<HTMLElement>(".note-formula");
      if (!node) return;
      event.preventDefault();
      openFormula(node);
    }} role="textbox" aria-label="笔记正文" aria-multiline
      onInput={() => save()} onBlur={() => void flush()}
      onPaste={e => {
        e.preventDefault();
        document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
      }} onDrop={e => e.preventDefault()} />
  </article>;
}
