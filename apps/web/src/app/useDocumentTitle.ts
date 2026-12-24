import { useEffect } from "react";

export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} — STUDY OS` : "STUDY OS — 个人学习与备考空间";
  }, [title]);
}
