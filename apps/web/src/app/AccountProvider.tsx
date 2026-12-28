import { guestAccount, hasGuestSession, isGuest, setGuest } from "../lib/guest";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  apiRequest,
  requireGuestLogin,
  SUBJECT_OPTIONS,
  type Account,
  type AccountPreferences,
  type AccountProfile,
  type AuthCapabilities,
  type ChangePasswordInput,
  type Density,
  type FontSize,
  type LearningPreferences,
  type LoginInput,
  type PreferencesPatch,
  type RegisterInput,
  type RegisterResponse,
  type ResetPasswordInput,
  type SessionInfo,
  type ThemeMode,
} from "../lib/api";

export { SUBJECT_OPTIONS };
export type {
  Account,
  AccountPreferences,
  AccountProfile,
  AuthCapabilities,
  Density,
  FontSize,
  LearningPreferences,
  PreferencesPatch,
  SessionInfo,
  ThemeMode,
};
export type SubjectValue = (typeof SUBJECT_OPTIONS)[number]["value"] | "";

export type AccountStatus = "loading" | "authenticated" | "anonymous" | "guest";

type Appearance = Pick<AccountPreferences, "theme" | "fontSize" | "density">;

const DEFAULT_APPEARANCE: Appearance = { theme: "light", fontSize: "md", density: "comfortable" };
const EMPTY_LEARNING: LearningPreferences = { defaultSubject: "", dailyGoalMinutes: 0 };
const APPEARANCE_CACHE_KEY = "study-os.appearance-cache.v1";

function appearanceFromPreferences(preferences: AccountPreferences): Appearance {
  return { theme: preferences.theme, fontSize: preferences.fontSize, density: preferences.density };
}

function readAppearanceCache(): Appearance | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(APPEARANCE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Appearance>;
    if (
      (parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system") &&
      (parsed.fontSize === "md" || parsed.fontSize === "lg" || parsed.fontSize === "xl") &&
      (parsed.density === "comfortable" || parsed.density === "compact")
    ) {
      return { theme: parsed.theme, fontSize: parsed.fontSize, density: parsed.density };
    }
  } catch {
    return null;
  }
  return null;
}

function persistAppearance(appearance: Appearance) {
  try {
    window.localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(appearance));
  } catch {
    // The visual preference still applies in memory if storage is unavailable.
  }
}

function clearAppearanceCache() {
  try {
    window.localStorage.removeItem(APPEARANCE_CACHE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function mergePreferences(previous: AccountPreferences, patch: PreferencesPatch): AccountPreferences {
  return {
    ...previous,
    ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
    ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
    ...(patch.density !== undefined ? { density: patch.density } : {}),
    learning: { ...previous.learning, ...(patch.learning ?? {}) },
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "操作失败，请稍后再试。";
}

type AccountContextValue = {
  status: AccountStatus;
  enterGuest: () => void;
  account: Account | null;
  capabilities: AuthCapabilities | null;
  preferences: AccountPreferences;
  resolvedTheme: "light" | "dark";
  login: (input: LoginInput, admin?: boolean) => Promise<Account>;
  register: (input: RegisterInput) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refresh: () => Promise<Account>;
  updateProfile: (patch: Partial<Omit<AccountProfile, "avatarUrl">>) => Promise<Account>;
  updatePreferences: (patch: PreferencesPatch) => Promise<Account>;
  updateLearning: (patch: Partial<LearningPreferences>) => Promise<Account>;
  uploadAvatar: (file: Blob, filename?: string) => Promise<Account>;
  removeAvatar: () => Promise<Account>;
  changePassword: (input: ChangePasswordInput) => Promise<{ revokedOtherSessions: number }>;
  listSessions: () => Promise<SessionInfo[]>;
  revokeSession: (sessionId: string) => Promise<{ revokedCurrent: boolean }>;
  resendVerification: () => Promise<{ sent: boolean }>;
  forgotPassword: (email: string) => Promise<{ accepted: boolean }>;
  resetPassword: (input: ResetPasswordInput) => Promise<{ reset: boolean }>;
  verifyEmail: (token: string) => Promise<{ verified: boolean }>;
  clearError: (error: unknown) => string;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AccountStatus>("loading");
  const [account, setAccount] = useState<Account | null>(null);
  const [capabilities, setCapabilities] = useState<AuthCapabilities | null>(null);
  const [appearance, setAppearance] = useState<Appearance>(() => readAppearanceCache() ?? DEFAULT_APPEARANCE);
  const preferenceQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [systemDark, setSystemDark] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  const resolvedTheme: "light" | "dark" =
    appearance.theme === "system" ? (systemDark ? "dark" : "light") : appearance.theme;

  const enterGuest = useCallback(() => {
    setGuest(true);
    setAccount(guestAccount);
    setStatus("guest");
  }, []);

  const applySignedOutState = useCallback(() => {
    setGuest(false);
    setAccount(null);
    setStatus("anonymous");
    setAppearance(DEFAULT_APPEARANCE);
    clearAppearanceCache();
  }, []);

  const applyAccount = useCallback((next: Account) => {
    setGuest(false);
    setAccount(next);
    setStatus("authenticated");
    const nextAppearance = appearanceFromPreferences(next.preferences);
    setAppearance(nextAppearance);
    persistAppearance(nextAppearance);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.fontSize = appearance.fontSize;
    root.dataset.density = appearance.density;
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme, appearance.fontSize, appearance.density]);

  useEffect(() => {
    let cancelled = false;

    const onUnauthorized = () => {
      if (!cancelled && !isGuest() && !hasGuestSession()) applySignedOutState();
    };
    window.addEventListener("study-os:unauthorized", onUnauthorized);

    async function bootstrap() {
      const [meResult, capabilityResult] = await Promise.allSettled([
        apiRequest<{ account: Account }>("/me"),
        apiRequest<{ capabilities: AuthCapabilities }>("/auth/capabilities"),
      ]);

      if (cancelled) return;
      if (capabilityResult.status === "fulfilled") setCapabilities(capabilityResult.value.capabilities);

      if (meResult.status === "fulfilled") {
        applyAccount(meResult.value.account);
      } else if (hasGuestSession()) {
        enterGuest();
      } else {
        applySignedOutState();
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
      window.removeEventListener("study-os:unauthorized", onUnauthorized);
    };
  }, [applyAccount, applySignedOutState, enterGuest]);

  const login = async (input: LoginInput, admin = false) => {
    const result = await apiRequest<{ account: Account }>(admin ? "/auth/admin-login" : "/auth/login", { method: "POST", body: input });
    applyAccount(result.account);
    return result.account;
  };

  const register = async (input: RegisterInput) => {
    const result = await apiRequest<RegisterResponse>("/auth/register", { method: "POST", body: input });
    if (result.account) applyAccount(result.account);
    return result;
  };

  const logout = async () => {
    if (status === "guest") {
      applySignedOutState();
      return;
    }
    try {
      await apiRequest<void>("/auth/logout", { method: "POST" });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    applySignedOutState();
  };

  const logoutAll = async () => {
    try {
      await apiRequest<void>("/auth/logout-all", { method: "POST" });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    applySignedOutState();
  };

  const refresh = async () => {
    const result = await apiRequest<{ account: Account }>("/me");
    applyAccount(result.account);
    return result.account;
  };

  const updateProfile = async (patch: Partial<Omit<AccountProfile, "avatarUrl">>) => {
    const result = await apiRequest<{ account: Account }>("/me/profile", { method: "PATCH", body: patch });
    applyAccount(result.account);
    return result.account;
  };

  const updatePreferences = async (patch: PreferencesPatch) => {
    if (isGuest()) requireGuestLogin("登录或注册后可保存个人设置。");
    if (!account) throw new ApiError(401, "AUTH_REQUIRED", "请先登录后再继续。");
    const previousAccount = account;
    const previousAppearance = appearance;
    const optimisticPreferences = mergePreferences(account.preferences, patch);
    const optimisticAccount = { ...account, preferences: optimisticPreferences };
    const nextAppearance = appearanceFromPreferences(optimisticPreferences);
    setAccount(optimisticAccount);
    setAppearance(nextAppearance);
    persistAppearance(nextAppearance);

    const request = preferenceQueue.current.then(() =>
      apiRequest<{ account: Account }>("/me/preferences", { method: "PATCH", body: patch }),
    );
    preferenceQueue.current = request.catch(() => undefined);

    try {
      const result = await request;
      applyAccount(result.account);
      return result.account;
    } catch (error) {
      setAccount(previousAccount);
      setAppearance(previousAppearance);
      persistAppearance(previousAppearance);
      throw error;
    }
  };

  const updateLearning = (patch: Partial<LearningPreferences>) => updatePreferences({ learning: patch });

  const uploadAvatar = async (file: Blob, filename = "avatar.webp") => {
    const formData = new FormData();
    formData.append("avatar", file, filename);
    const result = await apiRequest<{ account: Account }>("/me/avatar", { method: "POST", formData });
    applyAccount(result.account);
    return result.account;
  };

  const removeAvatar = async () => {
    const result = await apiRequest<{ account: Account }>("/me/avatar", { method: "DELETE" });
    applyAccount(result.account);
    return result.account;
  };

  const changePassword = (input: ChangePasswordInput) =>
    apiRequest<{ revokedOtherSessions: number }>("/auth/change-password", { method: "POST", body: input });

  const listSessions = async () => {
    const result = await apiRequest<{ sessions: SessionInfo[] }>("/auth/sessions");
    return result.sessions;
  };

  const revokeSession = async (sessionId: string) => {
    const result = await apiRequest<{ revokedCurrent: boolean }>(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    if (result.revokedCurrent) applySignedOutState();
    return result;
  };

  const resendVerification = () =>
    apiRequest<{ sent: boolean }>("/auth/resend-verification", { method: "POST" });

  const forgotPassword = (email: string) =>
    apiRequest<{ accepted: boolean }>("/auth/forgot-password", { method: "POST", body: { email } });

  const resetPassword = (input: ResetPasswordInput) =>
    apiRequest<{ reset: boolean }>("/auth/reset-password", { method: "POST", body: input });

  const verifyEmail = (token: string) =>
    apiRequest<{ verified: boolean }>("/auth/verify-email", { method: "POST", body: { token } });

  const preferences: AccountPreferences = account?.preferences ?? {
    ...appearance,
    learning: EMPTY_LEARNING,
  };

  const value = useMemo<AccountContextValue>(
    () => ({
      status,
      enterGuest,
      account,
      capabilities,
      preferences,
      resolvedTheme,
      login,
      register,
      logout,
      logoutAll,
      refresh,
      updateProfile,
      updatePreferences,
      updateLearning,
      uploadAvatar,
      removeAvatar,
      changePassword,
      listSessions,
      revokeSession,
      resendVerification,
      forgotPassword,
      resetPassword,
      verifyEmail,
      clearError: getErrorMessage,
    }),
    // Functions are intentionally refreshed with account/appearance state; only a single provider is mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, account, capabilities, preferences, resolvedTheme, appearance],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used inside AccountProvider");
  return context;
}
