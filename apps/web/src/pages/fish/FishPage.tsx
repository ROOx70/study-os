import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { useAccount } from "../../app/AccountProvider";
import { promptGuestLogin } from "../../lib/guest";
import { ApiError } from "../../lib/api";
import { changeFish, getFish, type FishState, type Item } from "../../lib/fish-api";
import { FishCorner, type Motion } from "./FishCorner";
import { useFishSound } from "./useFishSound";

export function FishPage() {
  const { account } = useAccount();
  const [state, setState] = useState<FishState>();
  const [motion, setMotion] = useState<Motion>("idle");
  const [tab, setTab] = useState("food");
  const [message, setMessage] = useState("");
  const sound = useFishSound(() => setMessage("浏览器未能播放音效，请点击试听并检查站点声音权限。"));
  const [busy, setBusy] = useState(false);
  const [replay, setReplay] = useState(0);
  const pending = useRef(new Map<string, string>());

  useEffect(() => {
    getFish().then(setState).catch(e => setMessage(e.message));
  }, []);

  function play(next: Motion, text: string, soundEnabled = state?.fish.sound) {
    if (soundEnabled) {
      sound.prepare();
      sound.play(next);
    }
    setReplay(value => value + 1);
    setMotion(next);
    setMessage(text);
  }

  async function submit(path: string, body: unknown, success: string, motion?: Motion) {
    if (busy) return;
    if (motion && state?.fish.sound) sound.prepare();
    setBusy(true);
    try {
      const updated = await changeFish(path, body);
      setState(updated);
      setMessage(success);
      if (motion) play(motion, success, updated.fish.sound);
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "操作失败，请重试。");
      return e instanceof ApiError && e.status >= 400 && e.status < 500;
    } finally { setBusy(false); }
  }

  async function useItem(item: Item) {
    if (account?.user.role === "guest") return promptGuestLogin("登录或注册后可购买鱼食和装饰。");
    if (!state) return;
    const owned = state.inventory[item.id];
    const equipped = state.equipment[item.slot] === item.id;
    if (tab === "bag" && item.slot !== "food") {
      await submit("/equip", { itemId: item.id, equipped: !equipped }, equipped ? "已卸下" : "已装备");
      return;
    }
    const operation = tab === "bag" && owned ? "feed" : "purchase";
    const key = "study-os.fish." + account?.user.id + "." + operation + "." + item.id;
    const requestId = pending.current.get(key) ?? sessionStorage.getItem(key) ?? crypto.randomUUID();
    sessionStorage.setItem(key, requestId);
    pending.current.set(key, requestId);
    const result = await submit("/" + operation, { itemId: item.id, requestId },
      operation === "feed" ? "吃到啦！" : "已放入背包", operation === "feed" ? "eat" : "happy");
    if (result) {
      pending.current.delete(key);
      sessionStorage.removeItem(key);
    }
  }

  if (!state) return <p role="status">{message || "正在打开小鱼角落…"}</p>;
  const { fish, items, inventory, equipment } = state;
  const displayed = items.filter(item => {
    if (tab === "bag") return inventory[item.id];
    if (tab === "food") return item.slot === "food";
    return (tab === "room") === ["plant", "sky", "floor", "water"].includes(item.slot) && item.slot !== "food";
  });
  return <section className="page-enter space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="font-serif text-3xl">我的电子小鱼</h1>
      <Link className="text-accent" to="/app/points">{state.balance / 2} SP · 积分中心 →</Link>
    </header>
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="min-w-0 space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="break-all font-serif text-2xl">{fish.name}</h2>
          <button onClick={() => {
            const name = prompt("小鱼的名字", fish.name)?.trim();
            if (name) void submit("", { name }, "已改名");
          }}>改名</button>
        </div>
        <FishCorner key={motion + replay} state={state} motion={motion} onFinish={() => setMotion("idle")} />
        <p className="text-sm text-muted">喂食 {fish.feeds} 次 · {items.filter(i => equipment[i.slot] === i.id).map(i => i.name).join("、") || "原始外观"}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => { setTab("bag"); setMessage("在背包里选择鱼食。"); }}>喂食</Button>
          <Button onClick={() => play("play", "小鱼朝你眨了眨眼。")}>逗一逗</Button>
          <Button disabled={!fish.animation} onClick={() => play("spin", "小鱼转了一圈。")}>转一圈</Button>
          <Button disabled={!fish.animation} onClick={() => play("roll", "小鱼翻了个跟头。")}>翻跟头</Button>
          <Button disabled={!fish.animation} onClick={() => play("swim", "去水里游一圈。")}>游一圈</Button>
          <Button onClick={() => play(motion === "sleep" ? "idle" : "sleep", motion === "sleep" ? "醒啦！" : "小鱼正在休息。")}>
            {motion === "sleep" ? "唤醒" : "休息"}
          </Button>
        </div>
        <p role="status" className="min-h-6 text-sm text-accent">{message}</p>
        <div className="flex flex-wrap gap-4 border-t border-line pt-4 text-sm">
          <select aria-label="水族环境" className="bg-surface text-ink" value={fish.environment} disabled={busy}
            onChange={e => submit("", { environment: e.target.value }, "环境已切换")}>
            <option value="pond">清池</option><option value="sea">浅海</option><option value="night">夜色</option>
          </select>
          <label>
            <input type="checkbox" checked={fish.animation} disabled={busy}
              onChange={e => submit("", { animation: e.target.checked }, "动画设置已保存")} /> 动画
          </label>
          <label>
            <input type="checkbox" checked={fish.sound} disabled={busy} onChange={e => {
              const enabled = e.target.checked;
              if (enabled) {
                sound.prepare();
                sound.play("play");
              } else sound.stop();
              void submit("", { sound: enabled }, enabled ? "小鱼音效已开启" : "小鱼音效已关闭");
            }} /> 音效
          </label>
          <button type="button" className="text-accent underline underline-offset-4" onClick={() => {
            setMessage("试听小鱼音效");
            sound.prepare();
            sound.play("eat");
          }}>试听</button>
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-4 border-b border-line">
          {Object.entries({ food: "鱼食", style: "鱼身装饰", room: "水族装饰", bag: "背包" }).map(([key, label]) =>
            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
              className={"pb-3 text-sm " + (tab === key ? "border-b-2 border-accent text-accent" : "text-muted")}>{label}</button>)}
        </div>
        {!displayed.length && <p className="py-6 text-muted">背包为空，先选一份鱼食吧。</p>}
        {displayed.map(item => {
          const owned = inventory[item.id];
          const equipped = equipment[item.slot] === item.id;
          const inBag = tab === "bag";
          return <div key={item.id} className="flex items-center gap-3 border-b border-line py-4">
            <span className="w-9 shrink-0 text-center font-mono text-xl text-accent">{item.preview}</span>
            <div className="min-w-0 flex-1">
              <strong>{item.name} {owned && item.slot === "food" ? "× " + owned : ""}</strong>
              <p className="text-xs leading-5 text-muted">{item.description}</p>
            </div>
            <Button size="sm" disabled={busy || (!inBag && Boolean(owned) && item.slot !== "food")}
              onClick={() => useItem(item)}>
              {inBag ? item.slot === "food" ? "喂食" : equipped ? "卸下" : "装备" :
                owned && item.slot !== "food" ? "已拥有" : item.price / 2 + " SP · 购买"}
            </Button>
          </div>;
        })}
      </div>
    </div>
  </section>;
}
