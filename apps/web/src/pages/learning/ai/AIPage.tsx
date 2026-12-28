import { isGuest, promptGuestLogin } from "../../../lib/guest";
import {
  BookOpen,
  CircleAlert,
  LoaderCircle,
  MessageSquareText,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { useDocumentTitle } from "../../../app/useDocumentTitle";
import { buttonStyles } from "../../../components/ui/Button";
import { cn } from "../../../lib/cn";
import { aiErrorMessage, getAiCapabilities, type AiCapabilities } from "../../../lib/ai-api";
import {
  CLIENT_AI_CONFIG_EVENT,
  readClientAiConfig,
  withClientAiConfig,
  type ClientAiConfig,
} from "../../../lib/ai-client-config";
import { ChatPanel } from "./ChatPanel";
import { LearningAnalysisPanel } from "./LearningAnalysisPanel";

type TabKey = "chat" | "analysis";

const TAB_ORDER: readonly TabKey[] = ["chat", "analysis"];

const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: "chat", label: "AI 对话", icon: MessageSquareText },
  { key: "analysis", label: "学习分析", icon: BookOpen },
];

export function AIPage() {
  useDocumentTitle("AI 工作空间");

  const [tab, setTab] = useState<TabKey>("chat");
  const [capabilities, setCapabilities] = useState<AiCapabilities | null>(null);
  const [clientConfig, setClientConfig] = useState<ClientAiConfig | null>(() => readClientAiConfig());
  const [capsLoading, setCapsLoading] = useState(true);
  const [capsError, setCapsError] = useState("");
  const [capsReloadKey, setCapsReloadKey] = useState(0);

  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({ chat: null, analysis: null });

  useEffect(() => {
    let cancelled = false;
    setCapsLoading(true);
    setCapsError("");
    getAiCapabilities()
      .then((data) => {
        if (cancelled) return;
        setCapabilities(data);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCapabilities(null);
        setCapsError(aiErrorMessage(error, "AI 能力状态暂时没有读取出来，请稍后重试。"));
      })
      .finally(() => {
        if (!cancelled) setCapsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [capsReloadKey]);

  useEffect(() => {
    const refreshClientConfig = () => setClientConfig(readClientAiConfig());
    window.addEventListener(CLIENT_AI_CONFIG_EVENT, refreshClientConfig);
    window.addEventListener("storage", refreshClientConfig);
    return () => {
      window.removeEventListener(CLIENT_AI_CONFIG_EVENT, refreshClientConfig);
      window.removeEventListener("storage", refreshClientConfig);
    };
  }, []);

  function retryCapabilities() {
    setCapsReloadKey((key) => key + 1);
  }

  function openAnalysisTab() {
    setTab("analysis");
    window.setTimeout(() => tabRefs.current.analysis?.focus(), 0);
  }

  function handleTabListKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const currentIndex = TAB_ORDER.indexOf(tab);
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % TAB_ORDER.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TAB_ORDER.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = TAB_ORDER[nextIndex];
    if (!next) return;
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  const effectiveCapabilities = useMemo(
    () => (capabilities ? withClientAiConfig(capabilities, clientConfig) : null),
    [capabilities, clientConfig],
  );
  const statusAvailable = effectiveCapabilities?.available === true;
  const hasClientModel = effectiveCapabilities?.models.some((model) => model.source === "client") === true;

  if (isGuest()) return <section className="space-y-5">
    <h1 className="font-serif text-3xl">AI 工作空间</h1>
    <p className="text-muted">在这里提问、查看学习分析和管理对话历史。</p>
    <button className={buttonStyles({ variant: "primary" })} onClick={() => promptGuestLogin("登录或注册后可使用 AI 对话和学习分析。")}>开始 AI 对话</button>
  </section>;

  return (
    <div className="page-stack page-enter min-w-0" data-testid="ai-page">
      <header className="flex min-w-0 flex-col gap-6 border-b border-line pb-7 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
        <div className="min-w-0">
          <p className="font-mono text-[0.6rem] uppercase tracking-[0.2em] text-accent">
            ASK &amp; REFLECT / AI 工作空间
          </p>
          <h1 className="mt-3 text-balance font-serif text-[clamp(2.05rem,3.8vw,3.6rem)] font-semibold leading-[1.15] tracking-[-0.04em] text-ink">
            AI 工作空间
            <span aria-hidden="true" className="text-accent">
              。
            </span>
          </h1>
          <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-muted">
            把问题问清楚，把学习看清楚。在「模型 API 设置」里填写自己的模型凭据，密钥只保存在当前浏览器；学习分析由固定规则从真实记录生成，不冒充 AI 判断。
          </p>
        </div>

        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 lg:justify-end">
          <Link to="/app/settings/ai" className={buttonStyles({ variant: "ghost", size: "sm" })}>
            <Settings2 className="size-3.5" aria-hidden="true" />
            模型 API 设置
          </Link>
          {capabilities ? (
            <div
              className={cn(
                "inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[0.7rem] font-medium leading-5",
                statusAvailable
                  ? "border-line bg-surface text-ink-soft"
                  : "border-clay/30 bg-clay-wash text-clay",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  statusAvailable ? "bg-success" : "bg-clay",
                )}
              />
                <span className="min-w-0 break-words">
                  {statusAvailable
                    ? hasClientModel
                      ? `AI 对话可用 · 含浏览器本地模型（共 ${effectiveCapabilities?.models.length ?? 0} 个）`
                      : `AI 对话可用 · ${effectiveCapabilities?.models.length ?? 0} 个模型`
                    : "AI 对话未配置 · 学习分析可用"}
              </span>
            </div>
          ) : capsLoading ? (
            <div
              className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[0.7rem] leading-5 text-muted"
              role="status"
            >
              <LoaderCircle className="size-3.5 animate-spin text-accent" aria-hidden="true" />
              正在检查 AI 配置…
            </div>
          ) : capsError ? (
            <div
              className="inline-flex min-w-0 items-center gap-2 rounded-full border border-clay/30 bg-clay-wash px-3 py-1.5 text-[0.7rem] leading-5 text-clay"
              role="status"
            >
              <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">AI 配置状态未读取</span>
            </div>
          ) : null}
        </div>
      </header>

      <div
        role="tablist"
        aria-label="AI 工作空间功能"
        aria-orientation="horizontal"
        onKeyDown={handleTabListKeyDown}
        className="inline-flex w-fit max-w-full items-center gap-1 rounded-full border border-line bg-surface p-1"
      >
        {TABS.map(({ key, label, icon: Icon }) => {
          const selected = tab === key;
          return (
            <button
              key={key}
              ref={(node) => {
                tabRefs.current[key] = node;
              }}
              type="button"
              role="tab"
              id={`ai-tab-${key}`}
              aria-selected={selected}
              aria-controls={`ai-panel-${key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex h-10 min-w-0 items-center gap-2 rounded-full px-4 text-[0.82rem] font-semibold transition-colors duration-200 sm:px-5",
                selected
                  ? "bg-primary text-on-primary"
                  : "text-ink-soft hover:bg-ink/[0.06] hover:text-ink",
              )}
              data-testid={`ai-tab-${key}`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      <div
        id="ai-panel-chat"
        role="tabpanel"
        aria-labelledby="ai-tab-chat"
        hidden={tab !== "chat"}
        className="min-w-0"
      >
        <ChatPanel
          capabilities={effectiveCapabilities}
          capabilitiesLoading={capsLoading}
          capabilitiesError={capsError}
          onRetryCapabilities={retryCapabilities}
          onOpenAnalysis={openAnalysisTab}
          active={tab === "chat"}
        />
      </div>

      <div
        id="ai-panel-analysis"
        role="tabpanel"
        aria-labelledby="ai-tab-analysis"
        hidden={tab !== "analysis"}
        className="min-w-0"
      >
        <LearningAnalysisPanel active={tab === "analysis"} />
      </div>
    </div>
  );
}

export default AIPage;
