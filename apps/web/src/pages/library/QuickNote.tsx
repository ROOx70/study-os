import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { library, type Book } from "../../lib/library-api";
import { Button } from "../../components/ui/Button";

export default function QuickNote() {
  const [open, setOpen] = useState(false);
  const [books, setBooks] = useState<Book[]>([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [bookId, setBookId] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    async function load() {
      let page = 1;
      const result: Book[] = [];
      while (!cancelled) {
        const response = await library.books("page=" + page++);
        result.push(...response.items);
        if (!response.more) break;
      }
      if (cancelled) return;
      setBooks(result);
      setBookId(current => current || result[0]?.id || "");
    }
    load().catch(e => setStatus(e.message));
    return () => { cancelled = true; };
  }, [open]);
  return <>
    <button type="button" className="text-sm text-accent" onClick={() => setOpen(!open)}>
      {open ? "收起笔记" : "快速记笔记"}
    </button>
    {open && <form className="grid gap-3 border-y border-line py-4" onSubmit={async event => {
      event.preventDefault();
      if (busy || !text.trim()) return;
      setBusy(true);
      try {
        await library.create({ title, notebookId: bookId, body: [text] });
        setTitle("");
        setText("");
        setStatus("已保存到书柜");
      } catch (e) { setStatus(e instanceof Error ? e.message : "保存失败"); }
      finally { setBusy(false); }
    }}>
      {books.length ? <>
        <select className="bg-surface p-2" aria-label="选择笔记本" value={bookId} onChange={e => setBookId(e.target.value)}>
          {books.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}
        </select>
        <input className="bg-surface p-2" placeholder="标题" maxLength={120} value={title} onChange={e => setTitle(e.target.value)} />
        <textarea className="bg-surface p-2" placeholder="记下这道题的思路…" maxLength={10000}
          value={text} onChange={e => setText(e.target.value)} />
        <Button type="submit" disabled={busy || !text.trim()}>保存笔记</Button>
      </> : <Link to="/app/library" className="text-accent">先新建笔记本 →</Link>}
      <p role="status">{status}</p>
    </form>}
  </>;
}
