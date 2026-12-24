import { CircleAlert, CircleCheck, Clock3, LockKeyhole, LogOut, Mail, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useAccount, type SessionInfo } from "../../app/AccountProvider";
import { useToast } from "../../app/ToastProvider";
import { Button } from "../../components/ui/Button";
import { Field, PasswordInput } from "../../components/ui/Form";
import { Modal } from "../../components/ui/Modal";
import { ApiError } from "../../lib/api";
import { cn } from "../../lib/cn";

type PasswordErrors = Partial<Record<"currentPassword" | "newPassword" | "confirmNewPassword", string>>;

function formatSessionTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString("zh-CN");
  }
}

export function AccountSettingsPage() {
  const { account, capabilities, changePassword, listSessions, revokeSession, logoutAll, resendVerification, clearError } = useAccount();
  const { showToast } = useToast();
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [sessionsError, setSessionsError] = useState("");
  const [pendingRevoke, setPendingRevoke] = useState<SessionInfo | null>(null);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [resending, setResending] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [passwordNotice, setPasswordNotice] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  async function loadSessions() {
    setSessionsError("");
    try {
      setSessions(await listSessions());
    } catch (error) {
      setSessionsError(clearError(error));
    }
  }

  useEffect(() => {
    void loadSessions();
    // Sessions are loaded once when this settings pane mounts; mutations reload them explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!account) return null;

  const timezone = account.profile.timezone;
  const accountEmail = account.user.email;

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: PasswordErrors = {};
    if (!currentPassword) next.currentPassword = "请输入当前密码。";
    if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      next.newPassword = "新密码至少 10 位，并同时包含字母和数字。";
    }
    if (!confirmNewPassword) next.confirmNewPassword = "请再次输入新密码。";
    else if (confirmNewPassword !== newPassword) next.confirmNewPassword = "两次输入的新密码不一致。";
    setPasswordErrors(next);
    setPasswordNotice("");
    setPasswordSuccess("");
    if (Object.keys(next).length > 0) return;

    setSavingPassword(true);
    try {
      const result = await changePassword({ currentPassword, newPassword, confirmNewPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordSuccess(
        result.revokedOtherSessions > 0
          ? `密码已更新，并已退出其他 ${result.revokedOtherSessions} 个登录会话。`
          : "密码已更新。",
      );
      showToast("密码已更新。", "success");
      await loadSessions();
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors) {
        setPasswordErrors({
          currentPassword: error.fieldErrors.currentPassword,
          newPassword: error.fieldErrors.newPassword,
          confirmNewPassword: error.fieldErrors.confirmNewPassword,
        });
      }
      setPasswordNotice(clearError(error));
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleResendVerification() {
    setVerificationNotice("");
    setResending(true);
    try {
      await resendVerification();
      setVerificationNotice(`验证邮件已发送到 ${accountEmail}。如果没有收到，请检查垃圾邮件箱。`);
    } catch (error) {
      setVerificationNotice(clearError(error));
    } finally {
      setResending(false);
    }
  }

  async function confirmRevoke() {
    if (!pendingRevoke) return;
    setRevoking(true);
    try {
      await revokeSession(pendingRevoke.id);
      setPendingRevoke(null);
      await loadSessions();
      showToast("已退出这个设备的登录会话。", "success");
    } catch (error) {
      showToast(clearError(error), "warning");
    } finally {
      setRevoking(false);
    }
  }

  async function confirmAllLogout() {
    setLoggingOutAll(true);
    try {
      await logoutAll();
      setConfirmLogoutAll(false);
    } catch (error) {
      showToast(clearError(error), "warning");
    } finally {
      setLoggingOutAll(false);
    }
  }

  return (
    <div className="flex flex-col gap-8" data-testid="account-settings-page">
      <section aria-labelledby="account-info-heading">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">01</span>
          <h2 id="account-info-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">账户信息</h2>
        </div>
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">用户名是登录身份，邮箱用于登录与安全通知。昵称、头像与学习目标在“个人资料”里修改。</p>
        <div className="paper-panel mt-4 grid gap-5 rounded-[20px] p-5 sm:grid-cols-3">
          <div>
            <p className="font-mono text-[0.54rem] uppercase tracking-[0.16em] text-muted">USERNAME</p>
            <p className="mt-1.5 break-words text-[0.92rem] font-semibold text-ink">{account.user.username}</p>
          </div>
          <div>
            <p className="font-mono text-[0.54rem] uppercase tracking-[0.16em] text-muted">EMAIL</p>
            <p className="mt-1.5 break-all text-[0.88rem] font-semibold text-ink">{account.user.email}</p>
            <p className={cn("mt-2 inline-flex items-center gap-1.5 text-[0.68rem]", account.user.emailVerified ? "text-success" : "text-muted")}>
              {account.user.emailVerified ? (
                <CircleCheck className="size-3.5" aria-hidden="true" />
              ) : (
                <Mail className="size-3.5" aria-hidden="true" />
              )}
              {account.user.emailVerified ? "邮箱已验证" : "邮箱尚未验证"}
            </p>
          </div>
          <div>
            <p className="font-mono text-[0.54rem] uppercase tracking-[0.16em] text-muted">SECURITY</p>
            <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-success-wash px-2.5 py-1 text-[0.7rem] font-medium text-success">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              密码已使用 Argon2id 哈希
            </p>
          </div>
        </div>
        {!account.user.emailVerified ? (
          <div className="mt-4 flex flex-col gap-3 rounded-[16px] border border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[0.8rem] font-semibold text-ink">邮箱验证</p>
              <p className="mt-1 text-[0.72rem] leading-6 text-muted">
                {capabilities?.emailDeliveryAvailable
                  ? "验证邮件会发送到上面的邮箱，验证链接 24 小时内有效。"
                  : capabilities === null
                    ? "正在确认邮件服务状态…"
                    : "邮件服务尚未配置，当前不能发送验证邮件。这不会阻止你使用其他账户功能。"}
              </p>
            </div>
            {capabilities?.emailDeliveryAvailable ? (
              <Button variant="secondary" size="sm" onClick={() => void handleResendVerification()} disabled={resending}>
                <Mail className="size-3.5" aria-hidden="true" />
                {resending ? "正在发送…" : "重新发送验证邮件"}
              </Button>
            ) : null}
          </div>
        ) : null}
        {verificationNotice ? (
          <p role="status" className="mt-3 rounded-[12px] bg-paper px-4 py-3 text-[0.76rem] leading-6 text-ink-soft">
            {verificationNotice}
          </p>
        ) : null}
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="password-heading">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">02</span>
          <h2 id="password-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">修改密码</h2>
        </div>
        <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">修改密码需要验证当前密码。更新成功后，其他设备上的登录会话会自动退出，当前设备保持登录。</p>
        <form onSubmit={handlePasswordSubmit} noValidate className="paper-panel mt-4 flex flex-col gap-5 rounded-[20px] p-5 sm:p-6">
          <Field label="当前密码" htmlFor="account-current-password" error={passwordErrors.currentPassword}>
            <PasswordInput
              id="account-current-password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                if (passwordErrors.currentPassword) setPasswordErrors((current) => ({ ...current, currentPassword: undefined }));
              }}
              placeholder="输入当前密码"
              leadingIcon={<LockKeyhole aria-hidden="true" />}
              invalid={Boolean(passwordErrors.currentPassword)}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="新密码" htmlFor="account-new-password" error={passwordErrors.newPassword} hint="至少 10 位，同时包含字母和数字。">
              <PasswordInput
                id="account-new-password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  if (passwordErrors.newPassword) setPasswordErrors((current) => ({ ...current, newPassword: undefined }));
                }}
                placeholder="输入新密码"
                leadingIcon={<LockKeyhole aria-hidden="true" />}
                invalid={Boolean(passwordErrors.newPassword)}
              />
            </Field>
            <Field label="确认新密码" htmlFor="account-confirm-password" error={passwordErrors.confirmNewPassword}>
              <PasswordInput
                id="account-confirm-password"
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(event) => {
                  setConfirmNewPassword(event.target.value);
                  if (passwordErrors.confirmNewPassword) setPasswordErrors((current) => ({ ...current, confirmNewPassword: undefined }));
                }}
                placeholder="再次输入新密码"
                leadingIcon={<LockKeyhole aria-hidden="true" />}
                invalid={Boolean(passwordErrors.confirmNewPassword)}
              />
            </Field>
          </div>
          {passwordNotice ? (
            <p role="alert" className="flex items-start gap-2.5 rounded-[12px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.78rem] leading-6 text-clay">
              <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
              {passwordNotice}
            </p>
          ) : null}
          {passwordSuccess ? (
            <p role="status" className="flex items-start gap-2.5 rounded-[12px] border border-success/25 bg-success-wash px-4 py-3 text-[0.78rem] leading-6 text-success">
              <CircleCheck className="mt-1 size-4 shrink-0" aria-hidden="true" />
              {passwordSuccess}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={savingPassword}>{savingPassword ? "正在更新密码…" : "更新密码"}</Button>
          </div>
        </form>
      </section>

      <div className="h-px bg-line" />

      <section aria-labelledby="sessions-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">03</span>
              <h2 id="sessions-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">登录会话</h2>
            </div>
            <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">这些是当前仍有效的登录设备。如果看到不认识的设备，立即退出它并修改密码。</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void loadSessions()}>
            刷新会话列表
          </Button>
        </div>

        <div className="mt-4 flex flex-col gap-2.5" data-testid="sessions-list">
          {sessions === null && !sessionsError ? (
            <p role="status" className="rounded-[16px] border border-dashed border-line px-4 py-8 text-center text-[0.78rem] text-muted">正在读取登录会话…</p>
          ) : null}
          {sessionsError ? (
            <p role="alert" className="rounded-[14px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.78rem] text-clay">{sessionsError}</p>
          ) : null}
          {sessions?.map((session) => (
            <article
              key={session.id}
              data-testid="session-item"
              className={cn(
                "flex flex-col gap-4 rounded-[16px] border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5",
                session.current ? "border-success/35 bg-success-wash/55" : "border-line bg-surface",
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[0.84rem] font-semibold text-ink">{session.device}</p>
                  {session.current ? (
                    <span className="rounded-full bg-success px-2 py-0.5 text-[0.61rem] font-semibold text-on-primary">当前设备</span>
                  ) : null}
                  {session.rememberMe ? (
                    <span className="rounded-full border border-line px-2 py-0.5 text-[0.6rem] text-muted">30 天记住登录</span>
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.68rem] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 className="size-3.5" aria-hidden="true" />
                    最近活动：{formatSessionTime(session.lastSeenAt, timezone)}
                  </span>
                  <span>登录于：{formatSessionTime(session.createdAt, timezone)}</span>
                  <span>有效至：{formatSessionTime(session.expiresAt, timezone)}</span>
                </div>
              </div>
              {!session.current ? (
                <Button variant="ghost" size="sm" onClick={() => setPendingRevoke(session)} className="shrink-0 self-start text-clay hover:bg-clay-wash sm:self-auto">
                  <LogOut className="size-3.5" aria-hidden="true" />
                  退出此会话
                </Button>
              ) : null}
            </article>
          ))}
          {sessions && sessions.length === 0 ? (
            <p className="rounded-[16px] border border-dashed border-line px-4 py-8 text-center text-[0.78rem] text-muted">当前没有其他登录会话。</p>
          ) : null}
        </div>

        <div className="mt-4 flex flex-col gap-3 rounded-[18px] border border-clay/20 bg-clay-wash/50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[0.8rem] font-semibold text-ink">退出所有设备</p>
            <p className="mt-1 text-[0.72rem] leading-6 text-muted">包括这台设备在内的所有登录会话都会立即失效，之后需要重新输入密码登录。</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirmLogoutAll(true)}
            className="shrink-0 self-start text-clay hover:bg-clay-wash sm:self-auto"
            data-testid="logout-all-button"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            退出所有设备
          </Button>
        </div>
      </section>

      <Modal
        open={Boolean(pendingRevoke)}
        onClose={() => {
          if (!revoking) setPendingRevoke(null);
        }}
        title="退出这个登录会话？"
        description={pendingRevoke ? `${pendingRevoke.device} 将立即退出，需要重新输入密码才能再次登录。` : ""}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingRevoke(null)} disabled={revoking}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void confirmRevoke()} disabled={revoking}>
              {revoking ? "正在退出…" : "确认退出"}
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 px-5 py-5 sm:px-6">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-clay-wash text-clay">
            <LogOut className="size-4" aria-hidden="true" />
          </span>
          <p className="text-[0.8rem] leading-7 text-ink-soft">如果这是你不再使用的设备或公共电脑，建议退出后顺便修改密码。</p>
        </div>
      </Modal>

      <Modal
        open={confirmLogoutAll}
        onClose={() => {
          if (!loggingOutAll) setConfirmLogoutAll(false);
        }}
        title="退出所有设备？"
        description="这个操作会撤销此账户当前的每一个登录会话，包括你正在使用的这一台设备。"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmLogoutAll(false)} disabled={loggingOutAll}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={() => void confirmAllLogout()} disabled={loggingOutAll}>
              {loggingOutAll ? "正在退出…" : "确认退出所有设备"}
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 px-5 py-5 sm:px-6">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-clay-wash text-clay">
            <CircleAlert className="size-4" aria-hidden="true" />
          </span>
          <p className="text-[0.8rem] leading-7 text-ink-soft">你的资料、题库与学习记录不会被删除，只是所有设备都需要重新登录。</p>
        </div>
      </Modal>
    </div>
  );
}
