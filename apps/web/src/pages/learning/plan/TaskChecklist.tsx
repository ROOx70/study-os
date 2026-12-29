import { Plus, X } from "lucide-react";
import { useRef } from "react";
import type { ChecklistItem } from "../../../lib/planning-api";
import { formatDateCn, weekdayLabel } from "./plan-shared";

export function TaskChecklist({ dates, selected, select, items, change, copy, pending, setPending }: {
  dates: string[];
  selected: string;
  select: (date: string) => void;
  items: ChecklistItem[];
  change: (items: ChecklistItem[]) => void;
  copy: () => void;
  pending: string;
  setPending: (value: string) => void;
}) {
  const entry = useRef<HTMLInputElement>(null);
  function add() {
    const title = pending.trim();
    if (!title || items.length >= 30) return;
    change([...items, { id: crypto.randomUUID(), title, done: false }]);
    setPending("");
    entry.current!.focus();
  }

  return <section className="rounded-2xl border border-line bg-paper p-4" aria-label="每日清单">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">每日清单</h3>
      <span className="text-sm text-muted">{items.length} / 30 项</span>
    </div>
    {dates.length > 1 && <div className="mt-3 flex flex-wrap items-center gap-2">
      <select className="min-w-0 rounded-lg border border-line bg-surface p-2 text-sm" aria-label="编辑哪一天"
        value={selected} onChange={e => select(e.target.value)}>
        {dates.map(date => <option value={date} key={date}>{formatDateCn(date)} · {weekdayLabel(date)}</option>)}
      </select>
      <button type="button" className="text-sm font-semibold text-accent" onClick={copy}>复制这天的清单到其他天</button>
    </div>}
    <ol className="mt-3 space-y-2">
      {items.map((item, index) => <li key={item.id} className="flex items-center gap-2">
        <input type="checkbox" checked={item.done} aria-label={"完成第 " + (index + 1) + " 项"}
          onChange={e => change(items.map(row => row.id === item.id ? { ...row, done: e.target.checked } : row))} />
        <input className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
          aria-label={"第 " + (index + 1) + " 项内容"} value={item.title} maxLength={120}
          onChange={e => change(items.map(row => row.id === item.id ? { ...row, title: e.target.value } : row))} />
        <button type="button" className="p-2 text-muted" aria-label={"删除第 " + (index + 1) + " 项"}
          onClick={() => change(items.filter(row => row.id !== item.id))}><X size={16} /></button>
      </li>)}
    </ol>
    <div className="mt-3 flex items-center gap-2">
      <input ref={entry} value={pending} onChange={e => setPending(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
        aria-label="新增小任务" placeholder="例如：做 5 道函数题" maxLength={120} disabled={items.length >= 30}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); }
        }} />
      <button type="button" className="flex items-center gap-1 text-sm font-semibold text-accent"
        onClick={add} disabled={items.length >= 30}><Plus size={16} />添加</button>
    </div>
    <p className="mt-2 text-sm text-muted">按回车连续添加。保存时会自动收录已输入的内容。</p>
  </section>;
}
