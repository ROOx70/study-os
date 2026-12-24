import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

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

export type PreviewProfile = {
  nickname: string;
  bio: string;
  goal: string;
  examName: string;
  examDate: string;
  timezone: string;
  avatarDataUrl: string | null;
};

export type LearningPreferences = {
  defaultSubject: SubjectValue;
  dailyGoalMinutes: number;
};

export type PreviewPreferences = {
  theme: ThemeMode;
  fontSize: FontSize;
  density: Density;
  learning: LearningPreferences;
};

type PreviewState = {
  profile: PreviewProfile;
  preferences: PreviewPreferences;
};

type PreviewContextValue = PreviewState & {
  resolvedTheme: "light" | "dark";
  updateProfile: (patch: Partial<PreviewProfile>) => void;
  updatePreferences: (patch: Partial<Pick<PreviewPreferences, "theme" | "fontSize" | "density">>) => void;
  updateLearning: (patch: Partial<LearningPreferences>) => void;
  resetAppearance: () => void;
};

const STORAGE_KEY = "study-os.preview.v1";

function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
  } catch {
    return "Asia/Shanghai";
  }
}

function getDefaults(): PreviewState {
  return {
    profile: {
      nickname: "",
      bio: "",
      goal: "",
      examName: "",
      examDate: "",
      timezone: browserTimeZone(),
      avatarDataUrl: null,
    },
    preferences: {
      theme: "light",
      fontSize: "md",
      density: "comfortable",
      learning: {
        defaultSubject: "",
        dailyGoalMinutes: 0,
      },
    },
  };
}

function loadState(): PreviewState {
  const defaults = getDefaults();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PreviewState> | null;
    const profile = (parsed?.profile ?? {}) as Partial<PreviewProfile>;
    const preferences = (parsed?.preferences ?? {}) as Partial<PreviewPreferences>;
    const learning = (preferences.learning ?? {}) as Partial<LearningPreferences>;
    return {
      profile: { ...defaults.profile, ...profile },
      preferences: {
        ...defaults.preferences,
        ...preferences,
        learning: { ...defaults.preferences.learning, ...learning },
      },
    };
  } catch {
    return defaults;
  }
}

const PreviewContext = createContext<PreviewContextValue | null>(null);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PreviewState>(loadState);
  const [systemDark, setSystemDark] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  const resolvedTheme: "light" | "dark" =
    state.preferences.theme === "system" ? (systemDark ? "dark" : "light") : state.preferences.theme;

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.fontSize = state.preferences.fontSize;
    root.dataset.density = state.preferences.density;
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme, state.preferences.fontSize, state.preferences.density]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // The preview can still run in memory when storage is blocked or full.
    }
  }, [state]);

  const value = useMemo<PreviewContextValue>(
    () => ({
      ...state,
      resolvedTheme,
      updateProfile: (patch) => setState((previous) => ({ ...previous, profile: { ...previous.profile, ...patch } })),
      updatePreferences: (patch) =>
        setState((previous) => ({
          ...previous,
          preferences: { ...previous.preferences, ...patch },
        })),
      updateLearning: (patch) =>
        setState((previous) => ({
          ...previous,
          preferences: {
            ...previous.preferences,
            learning: { ...previous.preferences.learning, ...patch },
          },
        })),
      resetAppearance: () =>
        setState((previous) => ({
          ...previous,
          preferences: { ...previous.preferences, theme: "light", fontSize: "md", density: "comfortable" },
        })),
    }),
    [state, resolvedTheme],
  );

  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>;
}

export function usePreview() {
  const context = useContext(PreviewContext);
  if (!context) throw new Error("usePreview must be used inside PreviewProvider");
  return context;
}
