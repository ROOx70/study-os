import { useEffect, useRef, useState } from "react";
import { MathfieldElement } from "mathlive";
import "mathlive/fonts.css";
import { ArrowLeft, ArrowRight, Delete, Redo2, Undo2 } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import "./formula.css";

MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

const structures = [
  ["分式", "\\frac{#?}{#?}"], ["平方根", "\\sqrt{#?}"], ["n 次根", "\\sqrt[#?]{#?}"],
  ["上标", "#@^{#?}"], ["下标", "#@_{#?}"], ["上下标", "#@_{#?}^{#?}"],
  ["括号", "\\left(#?\\right)"], ["绝对值", "\\left|#?\\right|"], ["向量", "\\vec{#?}"],
  ["求和", "\\sum_{#?}^{#?}#?"], ["积分", "\\int_{#?}^{#?}#?\\,dx"], ["极限", "\\lim_{#?\\to#?}#?"],
  ["矩阵", "\\begin{pmatrix}#?&#?\\\\#?&#?\\end{pmatrix}"],
  ["方程组", "\\begin{cases}#?\\\\#?\\end{cases}"],
  ["分段函数", "\\begin{cases}#?&#?\\\\#?&#?\\end{cases}"],
] as const;

const examples = [
  ["等差数列通项", "a_n=a_1+(n-1)d"],
  ["等差数列求和", "S_n=\\frac{n(a_1+a_n)}{2}"],
  ["一元二次方程求根", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}"],
  ["勾股定理", "a^2+b^2=c^2"],
  ["圆的面积", "S=\\pi r^2"],
  ["两点间距离", "d=\\sqrt{(x_2-x_1)^2+(y_2-y_1)^2}"],
  ["正弦与余弦", "\\sin^2\\theta+\\cos^2\\theta=1"],
  ["对数换底", "\\log_a b=\\frac{\\ln b}{\\ln a}"],
] as const;

const symbols = [
  "±", "×", "÷", "·", "≠", "≈", "≤", "≥", "∞", "π", "°", "∠", "⊥", "∥", "△", "→",
  "∈", "∉", "⊂", "⊆", "∪", "∩", "∅", "∀", "∃", "⇒", "⇔", "∧", "∨", "¬",
  "α", "β", "γ", "δ", "ε", "θ", "λ", "μ", "ρ", "σ", "φ", "ω", "Δ", "Σ", "Ω",
  "\\sin", "\\cos", "\\tan", "\\log", "\\ln", "\\partial", "\\nabla",
];
const keys = [..."789+−456×÷123=.()0xyabcndrtikmfz,"];
const tabs = ["结构", "符号", "常用公式", "键盘"] as const;

function mathField(latex: string) {
  const field = new MathfieldElement();
  field.mathVirtualKeyboardPolicy = "manual";
  field.value = latex;
  return field;
}

export function displayField(latex: string) {
  const display = mathField(latex);
  display.readOnly = true;
  display.tabIndex = -1;
  display.inert = true;
  display.setAttribute("aria-hidden", "true");
  return display;
}

function Preview({ value }: { value: string }) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const display = displayField(value.replace(/#[?@]/g, "\\square"));
    host.current!.replaceChildren(display);
    return () => display.remove();
  }, [value]);
  return <span ref={host} className="formula-preview" aria-hidden="true" />;
}

type FormulaProps = {
  initial: string;
  onCancel: () => void;
  onApply: (latex: string) => void;
  onDelete?: () => void;
};

export default function FormulaEditor({ initial, onApply, onCancel, onDelete }: FormulaProps) {
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  const [tab, setTab] = useState<typeof tabs[number]>("结构");
  const [latex, setLatex] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const [uppercase, setUppercase] = useState(false);

  useEffect(() => {
    const input = mathField(initial);
    field.current = input;
    input.setAttribute("aria-label", "公式内容");
    const sync = () => {
      setLatex(input.value);
      setInvalid(input.errors.length > 0);
    };
    input.addEventListener("input", sync);
    host.current!.append(input);
    sync();
    input.position = input.lastOffset;
    input.focus();
    return () => {
      input.removeEventListener("input", sync);
      input.remove();
      field.current = null;
    };
  }, [initial]);

  function insert(value: string) {
    const input = field.current!;
    input.focus();
    input.insert(value, { selectionMode: value.includes("#?") ? "placeholder" : "after" });
    if (matchMedia("(pointer: coarse)").matches && tab !== "键盘") setTab("键盘");
  }

  function command(action: "undo" | "redo" | "moveToPreviousChar" | "moveToNextChar" | "deleteBackward" | "moveToNextPlaceholder") {
    const input = field.current!;
    input.focus();
    input.executeCommand(action);
  }

  const error = latex.length > 4000 ? "公式太长，请分成多个公式。" :
    latex.includes("\\placeholder") ? "请填写公式中的空格。" :
    invalid ? "请检查公式中的符号或括号。" : "";
  return <Modal open title={onDelete ? "编辑公式" : "插入公式"} onClose={onCancel} size="lg"
    footer={<>
      {onDelete && <Button className="mr-auto" variant="ghost" onClick={onDelete}>删除公式</Button>}
      <Button variant="secondary" onClick={onCancel}>取消</Button>
      <Button disabled={!latex.trim() || Boolean(error)} onClick={() => onApply(latex)}>
        {onDelete ? "保存公式" : "插入笔记"}
      </Button>
    </>}>
    <div className="formula-editor" onMouseDown={event => {
      if ((event.target as Element).closest("button")) event.preventDefault();
    }}>
      <div className="formula-input" ref={host} />
      <div className="formula-controls">
        <button aria-label="撤销" onClick={() => command("undo")}><Undo2 /></button>
        <button aria-label="重做" onClick={() => command("redo")}><Redo2 /></button>
        <button aria-label="向左移动" onClick={() => command("moveToPreviousChar")}><ArrowLeft /></button>
        <button aria-label="向右移动" onClick={() => command("moveToNextChar")}><ArrowRight /></button>
        <button aria-label="退格" onClick={() => command("deleteBackward")}><Delete /></button>
        <button onClick={() => command("moveToNextPlaceholder")}>下一空</button>
      </div>
      <p className="formula-tip" role="status">{error || "点选结构，点击空格填写。也可直接输入 x^2 或 1/2。"}</p>
      <div className="formula-tabs" role="group" aria-label="公式工具">
        {tabs.map(name => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {(tab === "结构" || tab === "常用公式") && <div className={tab === "结构" ? "formula-grid" : "formula-grid formula-examples"}>
        {(tab === "结构" ? structures : examples).map(([label, value]) => (
          <button key={label} onClick={() => insert(value)}><Preview value={value} />{label}</button>
        ))}
      </div>}
      {tab === "键盘" && <div className="formula-tabs">
        <button aria-pressed={!uppercase} onClick={() => setUppercase(false)}>小写</button>
        <button aria-pressed={uppercase} onClick={() => setUppercase(true)}>大写</button>
      </div>}
      {(tab === "符号" || tab === "键盘") && <div className="formula-grid formula-keys">
        {(tab === "符号" ? symbols : uppercase ? keys.map(key => key.toUpperCase()) : keys).map(key => <button key={key} onClick={() => insert(key)}>
          {key.replace("\\", "")}
        </button>)}
      </div>}
    </div>
  </Modal>;
}
