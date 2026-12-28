import { isGuest, promptGuestLogin } from "./guest";

export type ThemeMode = "light" | "dark" | "system";
export type FontSize = "md" | "lg" | "xl";
export type Density = "comfortable" | "compact";

export const SUBJECT_OPTIONS = [
  { value: "chinese", label: "语文" },
  { value: "math", label: "数学" },
  { value: "english", label: "英语" },
  { value: "computer", label: "计算机专业课程" },
] as const;

export type SubjectValue = (typeof SUBJECT_OPTIONS)[number]["value"] | "";

export type AccountUser = {
  id: string;
  username: string;
  email: string;
  role: string;
  emailVerified: boolean;
  createdAt: string;
};

export type AccountProfile = {
  nickname: string;
  bio: string;
  goal: string;
  examName: string;
  examDate: string | null;
  timezone: string;
  avatarUrl: string | null;
};

export type LearningPreferences = {
  defaultSubject: SubjectValue;
  dailyGoalMinutes: number;
};

export type AccountPreferences = {
  theme: ThemeMode;
  fontSize: FontSize;
  density: Density;
  learning: LearningPreferences;
};

export type Account = {
  user: AccountUser;
  profile: AccountProfile;
  preferences: AccountPreferences;
};

export type AuthCapabilities = {
  emailVerificationRequired: boolean;
  emailDeliveryAvailable: boolean;
  passwordResetAvailable: boolean;
};

export type RegisterResponse = {
  account: Account | null;
  requiresEmailVerification: boolean;
  verificationEmailSent: boolean;
};

export type SessionInfo = {
  id: string;
  current: boolean;
  device: string;
  rememberMe: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
};

export type LoginInput = {
  identifier: string;
  password: string;
  rememberMe: boolean;
};

export type RegisterInput = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
};

export type ForgotPasswordInput = {
  email: string;
};

export type ResetPasswordInput = {
  token: string;
  newPassword: string;
  confirmNewPassword: string;
};

export type PreferencesPatch = Partial<Pick<AccountPreferences, "theme" | "fontSize" | "density">> & {
  learning?: Partial<LearningPreferences>;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string>;
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string>,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.requestId = requestId;
  }
}

let csrfToken: string | null = null;

async function fetchCsrfToken(): Promise<string> {
  let response: Response;
  try {
    response = await fetch("/api/v1/auth/csrf", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "无法连接账户服务，请检查服务是否已启动。");
  }

  if (!response.ok) {
    throw new ApiError(response.status, "CSRF_BOOTSTRAP_FAILED", "安全校验初始化失败，请刷新页面重试。");
  }
  const data = (await response.json()) as { csrfToken?: unknown };
  if (typeof data.csrfToken !== "string" || !data.csrfToken) {
    throw new ApiError(500, "CSRF_BOOTSTRAP_FAILED", "安全校验初始化失败，请刷新页面重试。");
  }
  csrfToken = data.csrfToken;
  return csrfToken;
}

async function ensureCsrfToken(): Promise<string> {
  return csrfToken ?? fetchCsrfToken();
}

export async function getCsrfToken(): Promise<string> {
  if (isGuest()) requireGuestLogin();
  return ensureCsrfToken();
}

export function requireGuestLogin(reason?: string): never {
  promptGuestLogin(reason);
  throw new ApiError(403, "GUEST_READ_ONLY", "请先登录或注册。");
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  formData?: FormData;
  retriedCsrf?: boolean;
};

export async function apiRequest<T>(pathname: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  if (isGuest() && !["/auth/login", "/auth/admin-login", "/auth/register", "/auth/forgot-password", "/auth/capabilities"].includes(pathname)) {
    if (method !== "GET") requireGuestLogin();
    const { guestData } = await import("./guest-data");
    return guestData(pathname) as T;
  }
  const headers: Record<string, string> = { Accept: "application/json" };
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(method);

  if (unsafe) headers["X-CSRF-Token"] = await ensureCsrfToken();

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`/api/v1${pathname}`, {
      method,
      headers,
      credentials: "include",
      body,
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "无法连接账户服务，请检查网络后重试。");
  }

  if (!response.ok) {
    type ErrorPayload = {
      error?: { code?: string; message?: string; fieldErrors?: Record<string, string>; requestId?: string };
    };
    let payload: ErrorPayload | null = null;
    try {
      payload = (await response.json()) as ErrorPayload;
    } catch {
      payload = null;
    }
    const error = payload?.error;

    if (response.status === 403 && error?.code === "CSRF_FAILED" && !options.retriedCsrf) {
      csrfToken = null;
      return apiRequest<T>(pathname, { ...options, retriedCsrf: true });
    }

    if (response.status === 401 && !isGuest()) {
      window.dispatchEvent(new Event("study-os:unauthorized"));
    }

    throw new ApiError(
      response.status,
      error?.code ?? "REQUEST_FAILED",
      error?.message ?? "请求失败，请稍后再试。",
      error?.fieldErrors,
      error?.requestId,
    );
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
