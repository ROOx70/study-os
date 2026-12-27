import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getFish, type FishState } from "../lib/fish-api";
import { library, type Summary } from "../lib/library-api";
import { FishCorner } from "./fish/FishCorner";

export function StudyExtras() {
  const [fish, setFish] = useState<FishState>();
  const [recent, setRecent] = useState<Summary[]>([]);
  useEffect(() => {
    let active = true;
    getFish().then(data => { if (active) setFish(data); }).catch(() => {});
    library.notes().then(page => { if (active) setRecent(page.items.slice(0, 3)); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return <section className="flex flex-wrap items-center justify-between gap-5 border-b border-line pb-5">
    {fish && <Link to="/app/fish" className="flex items-center gap-4">
      <FishCorner state={fish} compact />
      <span className="max-w-32 break-all">{fish.fish.name}</span>
    </Link>}
    <div className="min-w-0 flex-1 space-y-1">
      <Link to="/app/library" className="text-sm text-accent">{recent.length ? "最近编辑" : "我的笔记书柜"} →</Link>
      {recent.map(note => <Link className="block truncate text-sm" key={note.id}
        to={"/app/library/" + note.notebookId + "/" + note.id}>{note.title || "无标题"}</Link>)}
    </div>
    {fish && <Link to="/app/points" className="font-mono text-lg">{fish.balance / 2} SP →</Link>}
  </section>;
}
