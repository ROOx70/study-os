import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { library, type Content, type Note } from "../../lib/library-api";

type Draft = Content & { version: number; saveId: string };
type Queue = { pending: Draft | null; next: Draft | null };

export function useNoteAutosave(note: Note, userId: string, onSaved: () => void) {
  const prefix = "study-os.note." + userId + "." + note.id + ".";
  const [key] = useState(() => {
    if (userId === "guest") return "";
    const tab = sessionStorage.getItem("study-os.note.tab") ?? crypto.randomUUID();
    sessionStorage.setItem("study-os.note.tab", tab);
    const own = prefix + tab;
    if (localStorage.getItem(own)) return own;
    const drafts = Object.keys(localStorage).filter(name => name.startsWith(prefix));
    if (drafts.length === 1 && confirm("发现另一个窗口的未同步草稿，是否打开它？")) return drafts[0]!;
    return own;
  });
  const [queue] = useState<Queue>(() => {
    if (!key) return { pending: null, next: null };
    try {
      const saved = localStorage.getItem(key);
      const draft = saved ? JSON.parse(saved) as Queue : { pending: null, next: null };
      if (draft.pending?.saveId === note.lastSaveId) {
        draft.pending = null;
        if (draft.next) draft.next.version = note.version;
        else localStorage.removeItem(key);
      }
      return draft;
    } catch { return { pending: null, next: null }; }
  });
  const [initial] = useState(() => queue.next ?? queue.pending ?? note);
  const [status, setStatus] = useState("已保存");
  const [conflict, setConflict] = useState(false);
  const version = useRef(queue.next?.version ?? queue.pending?.version ?? note.version);
  const timer = useRef<number | undefined>(undefined);
  const firstEdit = useRef(0);
  const busy = useRef(false);
  const active = useRef(false);
  const blocked = useRef(false);
  const savedCallback = useRef(onSaved);
  savedCallback.current = onSaved;

  function persist() {
    try {
      if (queue.pending || queue.next) localStorage.setItem(key, JSON.stringify(queue));
      else localStorage.removeItem(key);
      return true;
    } catch {
      setStatus("本地草稿写入失败，请保持页面打开");
      return false;
    }
  }

  async function flush() {
    if (busy.current || blocked.current || !active.current) return;
    if (!queue.pending) {
      queue.pending = queue.next;
      queue.next = null;
    }
    if (!queue.pending) return;
    if (!navigator.onLine) { setStatus("离线 · 待同步"); return; }
    const draft = queue.pending;
    if (new Blob([JSON.stringify(draft)]).size > 125000) {
      setStatus("笔记过长，请拆分内容");
      queue.next ??= draft;
      queue.pending = null;
      persist();
      return;
    }
    busy.current = true;
    firstEdit.current = 0;
    setStatus("保存中…");
    persist();
    try {
      const result = await library.save(note.id, draft);
      version.current = result.version;
      queue.pending = null;
      if (queue.next) queue.next.version = result.version;
      persist();
      if (active.current) {
        setStatus(queue.next ? "待保存" : "已保存");
        savedCallback.current();
        if (queue.next) timer.current = window.setTimeout(flush, 800);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        blocked.current = true;
        setConflict(true);
        setStatus("版本冲突 · 草稿已保留");
      } else {
        setStatus(navigator.onLine ? "保存失败 · 点击重试" : "离线 · 待同步");
      }
    } finally { busy.current = false; }
  }

  function update(content: Content) {
    queue.next = { ...content, version: version.current, saveId: crypto.randomUUID() };
    if (persist()) setStatus(blocked.current ? "版本冲突 · 草稿已保留" : "待保存");
    clearTimeout(timer.current);
    firstEdit.current ||= Date.now();
    timer.current = window.setTimeout(flush, Math.max(0, Math.min(800, 5000 - (Date.now() - firstEdit.current))));
  }

  useEffect(() => {
    active.current = true;
    if (queue.pending || queue.next) void flush();
    const reconnect = () => void flush();
    window.addEventListener("online", reconnect);
    return () => {
      active.current = false;
      clearTimeout(timer.current);
      window.removeEventListener("online", reconnect);
    };
  }, [note.id]);

  async function saveCopy() {
    const draft = queue.next ?? queue.pending;
    if (!draft) return;
    const copy = await library.create({ title: draft.title, body: draft.body, notebookId: draft.notebookId });
    queue.next = null;
    queue.pending = null;
    persist();
    return copy;
  }

  return { initial, status, update, flush, conflict, saveCopy };
}
