import type { Account } from "./api";

const key = "study-os.guest.v1";
let active = false;

export function isGuest() {
  return active;
}

export function hasGuestSession() {
  try { return sessionStorage.getItem(key) === "1"; }
  catch { return false; }
}

export function setGuest(enabled: boolean) {
  active = enabled;
  try {
    if (enabled) sessionStorage.setItem(key, "1");
    else sessionStorage.removeItem(key);
  } catch {
    // The current visit can still continue if the browser denies storage.
  }
}

export const guestAccount: Account = {
  user: { id: "guest", username: "游客", email: "", role: "guest", emailVerified: false, createdAt: "" },
  profile: { nickname: "游客", bio: "", goal: "", examName: "", examDate: null, timezone: "Asia/Shanghai", avatarUrl: null },
  preferences: { theme: "light", fontSize: "md", density: "comfortable", learning: { defaultSubject: "", dailyGoalMinutes: 0 } },
};

export const guestPrompt = "study-os:guest-prompt";

export function promptGuestLogin(reason = "登录或注册后即可保存到你的学习空间。") {
  window.dispatchEvent(new CustomEvent(guestPrompt, { detail: reason }));
}
