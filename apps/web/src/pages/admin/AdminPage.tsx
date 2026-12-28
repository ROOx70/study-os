import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, History, LogOut, RefreshCw, Search, Users } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAccount } from "../../app/AccountProvider";
import { useDocumentTitle } from "../../app/useDocumentTitle";
import { BrandLoader, BrandLockup } from "../../components/Brand";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { ApiError, apiRequest } from "../../lib/api";
import { AnnouncementManager } from "./AnnouncementManager";
import { getAnnouncements, type Announcement } from "../../lib/announcements";
import { Megaphone } from "lucide-react";
import "./admin.css";

type User = {
  id: string;
  username: string;
  role: "USER" | "ADMIN";
  createdAt: string;
  disabledAt: string | null;
  emailVerifiedAt: string | null;
  points: { balance: number } | null;
  _count: { sessions: number; questions: number };
};
type HistoryRow = { id: string; actorId: string; targetId: string; actor: string; target: string; createdAt: string; action: string; detail: string };
type Overview = {
  users: number; disabled: number; activeSessions: number; questions: number; practices: number;
  exams: number; notebooks: number; notes: number; balance: number; checkedAt: string;
};
type Action = "disable" | "enable" | "revoke" | "adjust";
const labels = {
  announce: "发布公告", announcement_edit: "编辑公告", announcement_delete: "删除公告",
  announcement_pin: "置顶公告", announcement_unpin: "取消置顶",
  login: "登录", disable: "停用账号", enable: "恢复账号", revoke: "撤销会话", adjust: "调整积分" };
const time = (value: string) => new Date(value).toLocaleString("zh-CN", { hour12: false });
const points = (user: User) => (user.points?.balance ?? 0) / 2;

export function AdminPage() {
  const { account, status } = useAccount();
  useDocumentTitle("管理后台");
  if (status === "loading") return <BrandLoader fullHeight label="正在验证管理员身份…" />;
  if (status !== "authenticated" || account?.user.role !== "admin") return <Navigate to="/admin/login" replace />;
  return <Console username={account.user.username} />;
}

function Console({ username }: { username: string }) {
  const { logout, clearError } = useAccount();
  const navigate = useNavigate();
  const [overview, setOverview] = useState<Overview>();
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [tab, setTab] = useState<"users" | "history" | "announcements">("users");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<{ user: User; action: Action } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    async function load() {
      const summary = await apiRequest<Overview>("/admin/overview");
      if (!active) return;
      setOverview(summary);
      if (tab === "users") {
        const params = new URLSearchParams({ page: String(page), q: query, status: filter });
        const data = await apiRequest<{ items: User[]; total: number }>("/admin/users?" + params);
        if (!active) return;
        setUsers(data.items);
        setTotal(data.total);
        setMore(data.total > page * 20);
      } else if (tab === "announcements") {
        const data = await getAnnouncements(page);
        if (!active) return;
        setAnnouncements(data.items);
        setMore(data.more);
      } else {
        const data = await apiRequest<{ items: HistoryRow[]; more: boolean }>("/admin/actions?page=" + page);
        if (!active) return;
        setHistory(data.items);
        setMore(data.more);
      }
    }
    load().catch(e => {
      if (!active) return;
      if (e instanceof ApiError && [401, 403].includes(e.status)) navigate("/admin/login", { replace: true });
      else setError(e instanceof Error ? e.message : "无法读取管理数据。");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, filter, query, page, refresh, navigate]);

  async function signOut() {
    try {
      await logout();
      navigate("/admin/login", { replace: true });
    } catch (e) { setError(clearError(e)); }
  }

  return <div className="admin-workspace">
    <aside className="admin-rail">
      <BrandLockup />
      <nav aria-label="管理菜单">
        <button aria-pressed={tab === "users"} onClick={() => { setTab("users"); setPage(1); }}>
          <Users size={17} /> 用户管理
        </button>
        <button aria-pressed={tab === "announcements"} onClick={() => { setTab("announcements"); setPage(1); }}>
          <Megaphone size={17} /> 公告管理
        </button>
        <button aria-pressed={tab === "history"} onClick={() => { setTab("history"); setPage(1); }}>
          <History size={17} /> 操作记录
        </button>
      </nav>
      <Link to="/app"><ArrowLeft size={16} /> 学习空间</Link>
    </aside>
    <main className="admin-main">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
        <div>
          <p className="text-xs text-muted">STUDY OS · 管理后台</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold">站点概览</h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="max-w-32 truncate">{username}</span>
          <Button variant="secondary" size="sm" onClick={signOut}><LogOut size={15} /> 退出登录</Button>
        </div>
      </header>
      {error && <p className="my-4 text-clay" role="alert">{error}</p>}
      {overview && <>
        <dl className="admin-metrics">
          {[
            ["注册用户", overview.users], ["有效会话", overview.activeSessions],
            ["可用题目", overview.questions], ["已完成练习", overview.practices],
            ["已交卷考试", overview.exams], ["笔记本", overview.notebooks],
            ["笔记", overview.notes], ["积分余额合计", overview.balance / 2 + " SP"],
          ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="text-success">API 与数据库已连接 · {time(overview.checkedAt)}</span>
          <button className="flex items-center gap-1" onClick={() => setRefresh(v => v + 1)} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
        </div>
        {tab === "announcements" ? (
          <AnnouncementManager items={announcements} refresh={() => { setPage(1); setRefresh(v => v + 1); }} />
        ) : <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-serif text-2xl font-semibold">{tab === "users" ? "用户管理" : "操作记录"}</h2>
            {tab === "users" && <form className="admin-search" onSubmit={e => {
              e.preventDefault();
              setPage(1);
              setQuery(search.trim());
            }}>
              <select value={filter} aria-label="账号状态" onChange={e => { setFilter(e.target.value); setPage(1); }}>
                <option value="all">全部状态</option><option value="active">正常</option><option value="disabled">已停用</option>
              </select>
              <input type="search" placeholder="搜索用户名" aria-label="搜索用户名" value={search} maxLength={100}
                onChange={e => { setSearch(e.target.value); if (!e.target.value) { setQuery(""); setPage(1); } }} />
              <Button type="submit" size="sm" variant="secondary"><Search size={15} /> 搜索</Button>
            </form>}
          </div>
          {loading ? <p className="py-8 text-muted" role="status">正在读取…</p> : !error && (tab === "users" ? <>
            <p className="mt-3 text-xs text-muted">共 {total} 个匹配账号 · 全站已停用 {overview.disabled} 个</p>
            <div className="admin-list">
              {users.map(user => <article key={user.id} className="admin-user">
                <div className="min-w-0">
                  <strong className="break-words">{user.username}</strong>
                  <p className="mt-1 text-xs text-muted">{time(user.createdAt)} 注册</p>
                </div>
                <div className="text-sm">
                  <span className={user.disabledAt ? "text-clay" : "text-success"}>{user.disabledAt ? "已停用" : "正常"}</span>
                  <p className="mt-1 text-xs text-muted">{user.emailVerifiedAt ? "邮箱已验证" : "邮箱未验证"}</p>
                </div>
                <div className="flex flex-wrap gap-3 text-sm">
                  <span>{user._count.sessions} 个会话</span><span>{user._count.questions} 道题</span>
                  <strong>{points(user)} SP</strong>
                </div>
                {user.role === "ADMIN" ? <span className="text-sm text-accent">管理员</span> :
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setSelected({ user, action: "adjust" })}>调整积分</Button>
                    <Button size="sm" variant="ghost" disabled={!user._count.sessions}
                      onClick={() => setSelected({ user, action: "revoke" })}>撤销会话</Button>
                    <Button size="sm" variant="ghost" className={user.disabledAt ? "text-success" : "text-clay"}
                      onClick={() => setSelected({ user, action: user.disabledAt ? "enable" : "disable" })}>
                      {user.disabledAt ? "恢复" : "停用"}
                    </Button>
                  </div>}
              </article>)}
              {!users.length && <p className="py-6 text-muted">没有找到匹配的用户。</p>}
            </div>
          </> : <div className="admin-list">
            {history.map(row => <article key={row.id} className="admin-event">
              <time className="text-xs text-muted">{time(row.createdAt)}</time>
              <strong>{labels[row.action as keyof typeof labels] ?? row.action}</strong>
              <span className="break-words">{row.actor}{row.actorId === row.targetId ? "" : " → " + row.target}</span>
              <span className="break-words text-muted">{row.detail}</span>
            </article>)}
            {!history.length && <p className="py-6 text-muted">暂无操作记录。</p>}
          </div>)}
        </section>}
          {(page > 1 || more) && <footer className="mt-5 flex items-center justify-end gap-3 text-sm">
            <Button variant="secondary" size="sm" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>上一页</Button>
            第 {page} 页
            <Button variant="secondary" size="sm" disabled={!more || loading} onClick={() => setPage(page + 1)}>下一页</Button>
          </footer>}
      </>}
      {!overview && loading && <BrandLoader label="正在读取站点数据…" />}
      {selected && <ActionDialog {...selected} close={() => setSelected(null)} done={() => {
        setSelected(null);
        setRefresh(v => v + 1);
      }} />}
    </main>
  </div>;
}

function ActionDialog({ user, action, close, done }: { user: User; action: Action; close: () => void; done: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const description = {
    disable: "该用户将立即退出所有设备，恢复前无法登录。学习记录会保留。",
    enable: "恢复该账号的登录权限。",
    revoke: "该用户需要在所有设备上重新登录。",
    adjust: "当前余额 " + points(user) + " SP。正数增加积分，负数扣减积分。",
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if ((action === "adjust" || action === "disable") && !reason) return setError("请填写原因。");
    if (action === "adjust" && (!Number(amount) || points(user) + Number(amount) < 0)) return setError("请输入非零变动值，余额不能为负。");
    const body = action === "adjust" ? { action, requestId, reason, delta: Number(amount) * 2 } :
      action === "disable" ? { action, reason } : { action };
    setBusy(true);
    setError("");
    try {
      await apiRequest("/admin/users/" + user.id + "/actions", { method: "POST", body });
      done();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请重试。");
      setBusy(false);
    }
  }
  return <Modal open title={labels[action] + " · " + user.username} description={description[action]} onClose={() => { if (!busy) close(); }}>
    <form className="admin-form" onSubmit={submit}>
      {action === "adjust" && <label>积分变动（SP）
        <input type="number" required step="0.5" min={-points(user)} max={500000} value={amount}
          placeholder="例如 5 或 -2.5" onChange={e => setAmount(e.target.value)} />
        {amount && <span className="text-muted">调整后余额 {points(user) + Number(amount)} SP</span>}
      </label>}
      {(action === "adjust" || action === "disable") && <label>操作原因
        <input name="reason" required maxLength={160} />
      </label>}
      {error && <p role="alert" className="text-clay">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={close}>取消</Button>
        <Button type="submit" disabled={busy}>{busy ? "处理中…" : "确认" + labels[action]}</Button>
      </div>
    </form>
  </Modal>;
}
