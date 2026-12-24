import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { useDocumentTitle } from "../app/useDocumentTitle";
import { EmptyStateArt } from "../components/Illustrations";
import { buttonStyles } from "../components/ui/Button";

export function NotFoundPage({ standalone = false }: { standalone?: boolean }) {
  useDocumentTitle("页面未找到");
  const content = (
    <div className="page-enter mx-auto flex max-w-xl flex-col items-center py-12 text-center sm:py-20">
      <p className="font-mono text-[0.6rem] uppercase tracking-[0.22em] text-accent">404 / LOST PAGE</p>
      <EmptyStateArt className="mt-3 h-auto w-full max-w-[19rem]" />
      <h1 className="mt-1 font-serif text-[2.2rem] font-semibold leading-tight tracking-[-0.04em] text-ink">这一页还没有写下。</h1>
      <p className="mt-3 max-w-md text-[0.82rem] leading-7 text-muted">地址可能写错了，或这个页面尚未接入。回到学习首页，继续今天的一页。</p>
      <Link to="/app" className={buttonStyles({ variant: "primary", size: "md", className: "mt-6" })}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        回到学习首页
      </Link>
    </div>
  );

  if (!standalone) return content;
  return <div className="flex min-h-screen items-center justify-center bg-paper px-5 text-ink">{content}</div>;
}
