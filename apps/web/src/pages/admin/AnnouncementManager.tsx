import { useState, type FormEvent } from "react";
import { Pin, Plus } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { announcementDate, changeAnnouncement, publishAnnouncement, type Announcement } from "../../lib/announcements";

type Dialog = { type: "publish" } | { type: "edit" | "delete"; item: Announcement };

export function AnnouncementManager({ items, refresh }: { items: Announcement[]; refresh: () => void }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const item = dialog && dialog.type !== "publish" ? dialog.item : null;

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await action();
      setDialog(null);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请重试。");
    } finally { setBusy(false); }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const title = String(fields.get("title") ?? "").trim();
    const body = String(fields.get("body") ?? "").trim();
    if (item && dialog?.type === "delete") return run(() => changeAnnouncement(item, { action: "delete" }));
    if (!title || !body) return setError("请填写公告标题和正文。");
    if (item) return run(() => changeAnnouncement(item, { action: "edit", title, body }));
    return run(() => publishAnnouncement(title, body, fields.has("pinned")));
  }

  function open(next: Dialog) {
    setError("");
    setDialog(next);
  }
  return <section className="mt-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-serif text-2xl font-semibold">公告管理</h2>
      <Button onClick={() => open({ type: "publish" })} disabled={busy}><Plus size={16} />发布公告</Button>
    </div>
    <p className="mt-3 text-sm text-muted">发布后，登录用户可从右上角的通知查看。</p>
    {error && !dialog && <p role="alert" className="mt-3 text-clay">{error}</p>}
    <div className="admin-list">
      {!items.length && <p className="py-6 text-muted">暂无公告。</p>}
      {items.map(row => <article key={row.id} className="announcement-row">
        <div className="min-w-0">
          <h3 className="break-words font-semibold">
            {row.pinnedAt && <span className="mr-2 inline-flex items-center gap-1 text-xs text-accent"><Pin size={13} />置顶</span>}
            {row.title}
          </h3>
          <p className="mt-1 text-xs text-muted">{announcementDate(row)}</p>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-ink-soft">{row.body}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => open({ type: "edit", item: row })}>编辑</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() =>
            changeAnnouncement(row, { action: "pin", pinned: !row.pinnedAt }))}>{row.pinnedAt ? "取消置顶" : "置顶"}</Button>
          <Button size="sm" variant="ghost" className="text-clay" disabled={busy} onClick={() => open({ type: "delete", item: row })}>删除</Button>
        </div>
      </article>)}
    </div>
    {dialog && <Modal open title={dialog.type === "delete" ? "删除公告" : item ? "编辑公告" : "发布公告"}
      onClose={() => { if (!busy) setDialog(null); }}>
      <form className="admin-form" onSubmit={submit}>
        {dialog.type === "delete" ? <p className="break-words">确认删除「{item?.title}」？删除后用户将无法查看这条公告。</p> : <>
          <label>标题<input name="title" maxLength={100} required defaultValue={item?.title} /></label>
          <label>正文<textarea name="body" rows={7} maxLength={5000} required defaultValue={item?.body} /></label>
          {!item && <label className="flex items-center gap-2"><input type="checkbox" name="pinned" />发布后置顶</label>}
        </>}
        {error && <p role="alert" className="text-clay">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>取消</Button>
          <Button type="submit" disabled={busy}>{busy ? "处理中…" : dialog.type === "delete" ? "确认删除" : item ? "保存修改" : "确认发布"}</Button>
        </div>
      </form>
    </Modal>}
  </section>;
}
