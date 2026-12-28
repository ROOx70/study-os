import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { Button } from "../../components/ui/Button";
import { library, type Book, type Category, type Summary } from "../../lib/library-api";
import "./library.css";

const NoteEditor = lazy(() => import("./NoteEditor"));
const styles = { plain: "纯色", paper: "纸质", classic: "复古", manual: "学习手册", illustrated: "星空" };
const date = (value: string) => new Date(value).toLocaleDateString("zh-CN");

export function LibraryPage() {
  const { bookId, noteId } = useParams();
  const { account } = useAccount();
  const navigate = useNavigate();
  const [books, setBooks] = useState<Book[]>([]);
  const [notes, setNotes] = useState<Summary[]>([]);
  const [book, setBook] = useState<Book>();
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [trash, setTrash] = useState(false);
  const [editing, setEditing] = useState<Book | null>();
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const report = (e: unknown) => setError(e instanceof Error ? e.message : "加载失败，请重试。");
  const reload = () => setRefresh(v => v + 1);
  const showNotes = Boolean(bookId || search || trash);
  useEffect(() => {
    setEditing(undefined);
    setPage(1);
    setSearch("");
    setTrash(false);
    setCategory("");
    setBook(undefined);
    setError("");
  }, [bookId]);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const query = new URLSearchParams({ page: String(page) });
        if (category && !bookId) query.set("categoryId", category);
        if (trash) query.set("trash", "1");
        if (search.trim()) query.set("q", search.trim());
        if (bookId) query.set("notebookId", bookId);
        const [cats, shelf, items, selected] = await Promise.all([
          library.categories(),
          !bookId && (!search || trash) ? library.books(query.toString()) : null,
          showNotes ? library.notes(query.toString()) : null,
          bookId ? library.book(bookId) : null,
        ]);
        if (!current) return;
        setCategories(cats);
        setBooks(shelf?.items ?? []);
        setBook(selected ?? undefined);
        setNotes(items?.items ?? []);
        setMore(Boolean(shelf?.more || items?.more));
        setError("");
      } catch (e) { if (current) report(e); }
    }, search ? 280 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [bookId, noteId, category, search, trash, page, refresh, showNotes]);

  async function saveBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      await library.change(editing ? "notebooks/" + editing.id : "notebooks", data, editing ? "PATCH" : "POST");
      setEditing(undefined);
      setPage(1);
      setCategory("");
      reload();
    } catch (e) { report(e); } finally { setBusy(false); }
  }

  async function changeTrash(kind: string, id: string, title: string) {
    if (!trash && !confirm("将「" + title + "」移入回收站？")) return;
    try {
      await library.change(kind + "/" + id + (trash ? "/restore" : ""), trash ? {} : undefined, trash ? "POST" : "DELETE");
      if (kind === "notebooks" && bookId) navigate("/app/library");
      else if (id === noteId) navigate("/app/library/" + bookId);
      reload();
    } catch (e) { report(e); }
  }

  async function createNote() {
    if (!bookId || busy) return;
    setBusy(true);
    try {
      const note = await library.create({ title: "", body: [], notebookId: bookId });
      navigate("/app/library/" + bookId + "/" + note.id);
    } catch (e) { report(e); } finally { setBusy(false); }
  }

  return <section className="library page-enter">
    <header>
      <h1 className="font-serif text-3xl">{book?.title ?? (trash ? "回收站" : "我的笔记书柜")}</h1>
      {bookId ? <>
        <Link to="/app/library">返回书柜</Link>
        {noteId && <Link to={"/app/library/" + bookId}>笔记目录</Link>}
        <Button onClick={() => setEditing(book)} disabled={!book}>编辑封面</Button>
        <Button onClick={createNote} disabled={busy}>新建笔记</Button>
      </> : <>
        <Button onClick={() => { setTrash(!trash); setSearch(""); setPage(1); setEditing(undefined); }}>{trash ? "返回书柜" : "回收站"}</Button>
        {!trash && <Button onClick={() => setEditing(null)}>新建笔记本</Button>}
      </>}
    </header>
    {error && <p role="alert" className="text-clay">{error}</p>}
    {editing !== undefined && <form className="book-form" onSubmit={saveBook}>
      <label>名称<input name="title" defaultValue={editing?.title} required maxLength={80} /></label>
      <label>简介<input name="description" defaultValue={editing?.description} maxLength={240} /></label>
      <label>分类<select name="categoryId" defaultValue={editing?.categoryId} required>
        {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <button type="button" onClick={async () => {
        const name = prompt("新分类名称")?.trim();
        if (!name) return;
        try {
          const created = await library.change("categories", { name }) as Category;
          setCategories(list => [...list.filter(c => c.id !== created.id), created]);
        } catch (e) { report(e); }
      }}>＋ 新分类</button>
      <label>封面<select name="style" defaultValue={editing?.style}>
        {Object.entries(styles).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>颜色<input name="color" type="color" defaultValue={editing?.color ?? "#426659"} /></label>
      <Button disabled={busy} type="submit">保存</Button>
      <button type="button" onClick={() => setEditing(undefined)}>取消</button>
      {editing && <button type="button" className="text-clay" onClick={() => changeTrash("notebooks", editing.id, editing.title)}>删除笔记本</button>}
    </form>}
    <div className={bookId ? "book-open" : ""}>
      <div className={noteId ? "hidden md:block" : ""}>
        <div className="shelf-tools">
          <input type="search" placeholder="搜索笔记标题或正文" aria-label="搜索笔记" value={search} maxLength={100}
            onChange={e => { setSearch(e.target.value); setPage(1); }} />
          {!bookId && <select aria-label="分类" value={category} onChange={e => { setCategory(e.target.value); setPage(1); }}>
            <option value="">全部分类</option>
            {categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
          </select>}
        </div>
        {!trash && !bookId && !search && <div className="shelves">
          {books.map((item, index) => <Link key={item.id} to={"/app/library/" + item.id}
            className={"spine " + item.style} style={{ backgroundColor: item.color, height: 176 + index % 4 * 12 }}
            title={item.description + " · 创建于 " + date(item.createdAt)}>
            <small>{item.category.name}</small><strong>{item.title}</strong>
            <small>{item._count?.notes} 篇 · {date(item.updatedAt)}</small>
          </Link>)}
        </div>}
        {trash && books.map(item => <div className="note-row" key={item.id}>
          <span>笔记本 · {item.title}</span><button onClick={() => changeTrash("notebooks", item.id, item.title)}>恢复</button>
        </div>)}
        {notes.map(item => <div className="note-row" key={item.id}>
          <Link to={"/app/library/" + item.notebookId + "/" + item.id} aria-current={noteId === item.id ? "page" : undefined}>
            {item.title || "无标题"}<small>{item.notebook.title} · {date(item.updatedAt)}</small>
          </Link>
          <button onClick={() => changeTrash("notes", item.id, item.title || "无标题")}>{trash ? "恢复" : "删除"}</button>
        </div>)}
        {!books.length && !notes.length && !error && <p className="py-8 text-muted">
          {trash ? "回收站为空。" : search ? "没有匹配的笔记。" : bookId ? "新建第一篇笔记。" : "新建一本笔记本，放到书架上。"}
        </p>}
        <footer>
          {page > 1 && <button onClick={() => setPage(page - 1)}>上一页</button>}
          {more && <button onClick={() => setPage(page + 1)}>下一页</button>}
        </footer>
      </div>
      {noteId && account && <Suspense fallback={<p>正在打开笔记…</p>}>
        <NoteEditor key={account.user.id + noteId} id={noteId} userId={account.user.id} onSaved={reload} />
      </Suspense>}
      {bookId && !noteId && <div className="book-intro note-sheet">
        <h2 className="font-serif text-2xl">{book?.title}</h2>
        <p>{book?.description}</p>
        {book && <small>{book.category.name} · 创建于 {date(book.createdAt)} · 最近编辑 {date(book.updatedAt)}</small>}
      </div>}
    </div>
  </section>;
}
