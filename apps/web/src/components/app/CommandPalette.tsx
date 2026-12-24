import { ArrowRight, CornerDownLeft, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { primaryNav } from "../../app/navigation";
import { cn } from "../../lib/cn";
import { EmptyStateArt } from "../Illustrations";
import { Input } from "../ui/Form";
import { Modal } from "../ui/Modal";

const extraSearchItems = [
  { label: "外观设置", to: "/app/settings/appearance", caption: "主题、字号与密度", keywords: "主题 暗色 字号 密度 settings appearance" },
  { label: "学习偏好", to: "/app/settings/learning", caption: "默认科目与每日目标", keywords: "每日目标 默认科目 settings learning" },
  { label: "登录界面", to: "/login", caption: "返回登录页面", keywords: "login 登录" },
];

const searchItems = [...primaryNav, ...extraSearchItems];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return searchItems;
    return searchItems.filter((item) => `${item.label} ${item.caption} ${item.keywords ?? ""}`.toLowerCase().includes(normalized));
  }, [query]);

  const currentActiveIndex = Math.min(activeIndex, Math.max(results.length - 1, 0));

  function goTo(to: string) {
    onClose();
    navigate(to);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="搜索或跳转"
      description="在当前预览中跳转到页面。接入学习数据后，这里也会搜索题目、知识点与对话。"
      size="lg"
    >
      <div className="border-b border-line px-5 py-4 sm:px-6">
        <Input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((current) => (results.length ? (current + 1) % results.length : 0));
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((current) => (results.length ? (current - 1 + results.length) % results.length : 0));
            }
            if (event.key === "Enter" && results[currentActiveIndex]) {
              event.preventDefault();
              goTo(results[currentActiveIndex].to);
            }
          }}
          placeholder="输入页面名称，例如：题库、计划、外观…"
          leadingIcon={<Search aria-hidden="true" />}
          aria-label="搜索页面"
          aria-controls="command-results"
        />
      </div>

      <div id="command-results" role="listbox" aria-label="可跳转页面" className="max-h-[min(56vh,29rem)] overflow-y-auto px-3 py-3 sm:px-4">
        {results.length > 0 ? (
          results.map((item, index) => {
            const isCurrent = pathname === item.to;
            const isActive = index === currentActiveIndex;
            return (
              <button
                key={item.to}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => goTo(item.to)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-[11px] px-3 py-3 text-left transition-colors",
                  isActive ? "bg-primary text-on-primary" : "text-ink hover:bg-ink/[0.045]",
                )}
              >
                <span className={cn("min-w-0 flex-1")}>
                  <span className="flex items-center gap-2 text-[0.84rem] font-semibold">
                    {item.label}
                    {isCurrent ? (
                      <span className={cn("rounded-full px-2 py-0.5 font-mono text-[0.5rem] uppercase tracking-[0.1em]", isActive ? "bg-on-primary/15 text-on-primary" : "bg-success-wash text-success")}>
                        当前
                      </span>
                    ) : null}
                  </span>
                  <span className={cn("mt-0.5 block text-[0.7rem] leading-5", isActive ? "text-on-primary/70" : "text-muted")}>{item.caption}</span>
                </span>
                <ArrowRight className={cn("size-4 shrink-0 transition-transform", isActive ? "translate-x-0.5 text-on-primary" : "text-muted")} aria-hidden="true" />
              </button>
            );
          })
        ) : (
          <div className="flex flex-col items-center py-7 text-center">
            <EmptyStateArt className="h-28 w-56" />
            <p className="mt-1 text-[0.84rem] font-semibold text-ink">没有找到匹配的页面</p>
            <p className="mt-1 text-[0.72rem] leading-6 text-muted">试试“首页”“刷题”“外观”或“资料”。</p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line bg-paper/60 px-5 py-3 font-mono text-[0.58rem] text-muted sm:px-6">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-line bg-surface px-1.5 py-0.5">↑</kbd>
          <kbd className="rounded border border-line bg-surface px-1.5 py-0.5">↓</kbd>
          选择
        </span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-line bg-surface px-1.5 py-0.5">Esc</kbd>
          关闭
        </span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <CornerDownLeft className="size-3" aria-hidden="true" />
          回车跳转
        </span>
      </div>
    </Modal>
  );
}
