import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { getEntries, getWallet, startGroup, type Entry, type Wallet } from "../../lib/points-api";

export function PointsPage() {
  const navigate = useNavigate();
  const [wallet, setWallet] = useState<Wallet>();
  const [rows, setRows] = useState<Entry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const report = (e: unknown) => setError(e instanceof Error ? e.message : "请求失败，请重试。");

  useEffect(() => {
    Promise.all([getWallet(), getEntries()]).then(([account, history]) => {
      setWallet(account);
      setRows(history.rows);
      setCursor(history.next);
    }).catch(report);
  }, []);

  async function open() {
    setBusy(true);
    try {
      const id = wallet?.active?.id ?? (await startGroup()).sessionId;
      navigate("/app/practice/session/" + id);
    } catch (e) { report(e); } finally { setBusy(false); }
  }

  async function more() {
    if (!cursor) return;
    setBusy(true);
    try {
      const history = await getEntries(cursor);
      setRows(prev => [...prev, ...history.rows]);
      setCursor(history.next);
    } catch (e) { report(e); } finally { setBusy(false); }
  }

  return <section className="page-enter space-y-7">
    <h1 className="font-serif text-3xl text-ink">积分中心</h1>
    {error && <p role="alert" className="text-clay">{error}</p>}
    {wallet && <>
      <div className="flex flex-wrap items-end gap-8 border-y border-line py-6">
        <div className="mr-auto text-muted">当前余额
          <div className="font-serif text-5xl text-ink">{wallet.balance / 2} <small className="text-base">SP</small></div>
        </div>
        <p>累计获得 <strong>{wallet.earned / 2} SP</strong></p>
        <p>累计消费 <strong>{wallet.spent / 2} SP</strong></p>
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="space-y-4 lg:order-last">
          <h2 className="font-serif text-xl">积分练习</h2>
          <p className="text-sm leading-7 text-muted">每组 15 道客观题，答满后结算。中途离开可继续作答。</p>
          <Button disabled={busy} onClick={open}>{wallet.active ? "继续练习 · " + wallet.active.answered + "/15" : "开始 15 题练习"}</Button>
          <dl className="space-y-2 text-sm text-ink-soft">
            <div>答对 12–15 题，每题 1 SP</div>
            <div>答对 8–11 题，每题 0.5 SP</div>
            <div>答对 0–7 题，0 SP</div>
          </dl>
        </aside>
        <div>
          <h2 className="mb-3 font-serif text-xl">积分流水</h2>
          {!rows.length && <p className="text-sm text-muted">完成首组练习后可查看记录。</p>}
          {rows.map(row => <div key={row.id} className="flex justify-between gap-3 border-b border-line py-4">
            <div className="min-w-0 break-words">{row.reason}
              <p className="text-xs text-muted">{new Date(row.createdAt).toLocaleString("zh-CN")}</p>
            </div>
            <div className="shrink-0 text-right font-mono">
              <strong className={row.delta < 0 ? "text-clay" : "text-success"}>{row.delta > 0 ? "+" : ""}{row.delta / 2} SP</strong>
              <p className="text-xs text-muted">{row.before / 2} → {row.after / 2}</p>
            </div>
          </div>)}
          {cursor && <Button disabled={busy} onClick={more}>更多记录</Button>}
        </div>
      </div>
    </>}
  </section>;
}
