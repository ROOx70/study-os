import { useEffect, useState } from "react";
import { ArrowLeft, Bell, Pin } from "lucide-react";
import { IconButton } from "../ui/Button";
import { announcementDate, getAnnouncements, readAnnouncement, type Announcement, type Announcements } from "../../lib/announcements";

export function Notifications({ open, toggle }: { open: boolean; toggle: () => void }) {
  const [data, setData] = useState<Announcements>();
  const [selected, setSelected] = useState<Announcement>();
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!open) {
      setPage(1);
      setSelected(undefined);
    }
    setError("");
    setLoading(true);
    getAnnouncements(open ? page : 1).then(result => {
      if (active) setData(result);
    }).catch(e => {
      if (active) setError(e instanceof Error ? e.message : "通知加载失败。");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, page]);

  async function show(item: Announcement) {
    setSelected(item);
    if (item.read) return;
    try {
      await readAnnouncement(item);
      setData(prev => prev && ({
        ...prev, unread: Math.max(prev.unread - 1, 0),
        items: prev.items.map(row => row.id === item.id && row.revision === item.revision ? { ...row, read: true } : row),
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "已读状态未保存。");
    }
  }

  return <>
    <IconButton label="通知" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" className="relative">
      <Bell className="size-[1.05rem]" aria-hidden="true" />
      {Boolean(data?.unread) && <span className="absolute right-0 top-0 min-w-4 rounded-full bg-accent px-1 text-[.62rem] leading-4 text-on-accent">
        {data!.unread > 99 ? "99+" : data!.unread}
      </span>}
    </IconButton>
    {open && <div role="dialog" aria-label="通知"
      className="paper-panel-raised pop-enter fixed inset-x-3 top-[var(--header-height)] z-50 max-h-[min(70dvh,32rem)] overflow-y-auto rounded-[18px] p-5 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[23rem]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">通知</h2>
        <span className="text-xs text-muted">{data?.unread ?? 0} 条未读</span>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-clay">{error}</p>}
      {loading ? <p className="py-5 text-muted">正在读取公告…</p> : selected ? <article className="mt-4">
        <button className="flex items-center gap-1 text-sm text-accent" onClick={() => setSelected(undefined)}>
          <ArrowLeft size={15} /> 返回列表
        </button>
        <h3 className="mt-4 break-words font-serif text-lg font-semibold">{selected.title}</h3>
        <p className="mt-1 text-xs text-muted">{announcementDate(selected)}</p>
        <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7">{selected.body}</p>
      </article> : !error && <>
        {!data?.items.length && <p className="py-6 text-center text-sm text-muted">暂无公告</p>}
        {data?.items.map(item => <button key={item.id} type="button" onClick={() => void show(item)}
          className="block w-full border-b border-line py-4 text-left hover:text-accent">
          <span className="block break-words text-sm font-semibold">
            {item.pinnedAt && <span className="mr-2 inline-flex items-center gap-1 text-xs text-accent"><Pin size={12} />置顶</span>}
            {item.title}
            {!item.read && <span className="ml-2 inline-block size-1.5 rounded-full bg-accent" aria-label="未读" />}
          </span>
          <span className="mt-1 block text-xs text-muted">{announcementDate(item)}</span>
        </button>)}
        {(page > 1 || data?.more) && <div className="mt-3 flex justify-between text-xs">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>上一页</button>
          <button disabled={!data?.more} onClick={() => setPage(page + 1)}>下一页</button>
        </div>}
      </>}
    </div>}
  </>;
}
