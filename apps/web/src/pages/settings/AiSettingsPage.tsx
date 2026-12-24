import {
  ArrowUpRight,
  CircleCheck,
  KeyRound,
  LockKeyhole,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useToast } from "../../app/ToastProvider";
import { Button, buttonStyles } from "../../components/ui/Button";
import { Field, Input, PasswordInput, Select } from "../../components/ui/Form";
import { Modal } from "../../components/ui/Modal";
import {
  clearClientAiConfig,
  CLIENT_AI_PRESETS,
  draftFromPreset,
  findClientAiPreset,
  readClientAiConfig,
  saveClientAiConfig,
  validateClientAiDraft,
  type ClientAiConfig,
  type ClientAiConfigDraft,
  type ClientAiDraftErrors,
} from "../../lib/ai-client-config";
import { cn } from "../../lib/cn";

function draftFromSaved(config: ClientAiConfig): ClientAiConfigDraft {
  return {
    presetId: config.presetId,
    label: config.label,
    type: config.type,
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    ...(config.modelLabel ? { modelLabel: config.modelLabel } : {}),
  };
}

export function AiSettingsPage() {
  const { showToast } = useToast();
  const modelListId = useId();
  const initialSaved = readClientAiConfig();
  const [saved, setSaved] = useState<ClientAiConfig | null>(initialSaved);
  const [draft, setDraft] = useState<ClientAiConfigDraft>(() =>
    initialSaved ? draftFromSaved(initialSaved) : draftFromPreset(CLIENT_AI_PRESETS[0]!),
  );
  const [errors, setErrors] = useState<ClientAiDraftErrors>({});
  const [notice, setNotice] = useState("");
  const [clearOpen, setClearOpen] = useState(false);
  const activePreset = findClientAiPreset(draft.presetId);
  const isCustom = draft.presetId === "custom";

  function clearFieldError(field: string) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setNotice("");
  }

  function changePreset(presetId: string) {
    const preset = findClientAiPreset(presetId);
    setDraft(draftFromPreset(preset));
    setErrors({});
    setNotice("");
  }

  function changeModel(model: string) {
    const suggestion = activePreset.models.find((item) => item.id === model);
    setDraft((current) => ({
      ...current,
      model,
      modelLabel: suggestion?.label ?? "",
    }));
    clearFieldError("model");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateClientAiDraft(draft);
    setErrors(nextErrors);
    setNotice("");
    if (Object.keys(nextErrors).length > 0) return;
    try {
      const stored = saveClientAiConfig(draft);
      setSaved(stored);
      setDraft(draftFromSaved(stored));
      setNotice("已保存到当前浏览器。现在可以到「AI 工作空间」使用这个模型了。");
      showToast("AI 模型 API 配置已保存到当前浏览器。", "success");
    } catch {
      setNotice("浏览器没有允许保存本地配置。请关闭无痕模式或检查浏览器存储设置后重试。");
    }
  }

  function handleClear() {
    try {
      clearClientAiConfig();
      setSaved(null);
      setDraft(draftFromPreset(CLIENT_AI_PRESETS[0]!));
      setErrors({});
      setNotice("已清除当前浏览器中的模型 API 配置。");
      setClearOpen(false);
      showToast("已清除浏览器中的模型 API 配置。", "info");
    } catch {
      setNotice("浏览器没有允许修改本地配置，请检查浏览器存储设置后重试。");
    }
  }

  return (
    <div className="flex flex-col gap-7" data-testid="ai-settings-page">
      <section className="paper-panel overflow-hidden rounded-[24px] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[0.58rem] uppercase tracking-[0.18em] text-accent">
              BRING YOUR OWN KEY / 客户端模型 API
            </p>
            <h2 className="mt-3 font-serif text-[clamp(1.8rem,2.7vw,2.5rem)] font-semibold leading-tight tracking-[-0.035em] text-ink">
              用你自己的 AI 模型
            </h2>
            <p className="mt-3 max-w-2xl text-[0.82rem] leading-7 text-ink-soft">
              在这里填写模型服务商的接口地址、模型 ID 和 API Key。配置保存在当前浏览器，不需要管理员修改服务器环境变量。
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-paper px-3 py-1.5 text-[0.68rem] font-medium text-ink-soft">
            <LockKeyhole className="size-3.5 text-accent" aria-hidden="true" />
            只保存在当前浏览器
          </span>
        </div>

        <div className="mt-5 grid gap-2.5 rounded-[16px] border border-line bg-paper/60 px-4 py-3.5 text-[0.74rem] leading-6 text-ink-soft sm:grid-cols-3">
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-1 size-3.5 shrink-0 text-success" aria-hidden="true" />
            <span>API Key 不写入账户数据库，也不会跟随账户同步到其他设备。</span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-1 size-3.5 shrink-0 text-success" aria-hidden="true" />
            <span>发送消息时由 STUDY OS API 在内存中转发到模型服务商，不记录密钥。</span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-1 size-3.5 shrink-0 text-success" aria-hidden="true" />
            <span>避免在公共电脑填写；离开时请清除配置或清理浏览器数据。</span>
          </p>
        </div>
      </section>

      {saved ? (
        <section
          aria-label="当前浏览器已保存的模型配置"
          className="flex flex-wrap items-start justify-between gap-4 rounded-[20px] border border-success/30 bg-success-wash px-5 py-4.5 sm:px-6"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-success/15 text-success" aria-hidden="true">
              <CircleCheck className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[0.8rem] font-semibold text-ink">当前浏览器已保存模型配置</p>
              <p className="mt-0.5 break-words text-[0.74rem] leading-6 text-ink-soft">
                {saved.label} · {saved.modelLabel?.trim() || saved.model}
              </p>
              <p className="mt-0.5 break-all font-mono text-[0.65rem] leading-5 text-muted">{saved.baseUrl}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/app/ai" className={buttonStyles({ variant: "primary", size: "sm" })}>
              去 AI 工作空间
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
            <Button variant="ghost" size="sm" onClick={() => setClearOpen(true)}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              清除配置
            </Button>
          </div>
        </section>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="paper-panel flex flex-col gap-7 rounded-[24px] p-6 sm:p-8">
        <section aria-labelledby="ai-client-provider-heading">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">01</span>
            <h2 id="ai-client-provider-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">
              服务商与接口
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
            先选择服务商预设，再填写你在该服务商申请的 API Key 与模型 ID。模型 ID 可以从建议中选择，也可以手动输入任意该服务商支持的模型。
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Field label="服务商预设" htmlFor="ai-settings-preset" hint="切换预设会清空当前填写的 API Key。">
              <Select id="ai-settings-preset" value={draft.presetId} onChange={(event) => changePreset(event.target.value)}>
                {CLIENT_AI_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="连接名称" htmlFor="ai-settings-name" error={errors.label} hint="显示在模型选择器中，例如「我的 DeepSeek」。">
              <Input
                id="ai-settings-name"
                value={draft.label}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, label: event.target.value }));
                  clearFieldError("label");
                }}
                maxLength={60}
                placeholder="我的模型"
                autoComplete="off"
                invalid={Boolean(errors.label)}
              />
            </Field>
            <Field
              label="接口地址"
              htmlFor="ai-settings-base-url"
              error={errors.baseUrl}
              hint={
                isCustom
                  ? "只支持 HTTPS，且域名需要在服务端允许列表内。官方预设服务商可直接使用。"
                  : draft.type === "anthropic"
                    ? "填写 Anthropic 根地址，不要包含 /v1/messages；请求会自动补全。"
                    : "例如 https://api.deepseek.com/v1；请求会自动补全 /chat/completions。"
              }
            >
              <Input
                id="ai-settings-base-url"
                type="url"
                value={draft.baseUrl}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, baseUrl: event.target.value }));
                  clearFieldError("baseUrl");
                }}
                maxLength={500}
                placeholder="https://api.deepseek.com/v1"
                autoComplete="off"
                spellCheck={false}
                invalid={Boolean(errors.baseUrl)}
              />
            </Field>
            <Field
              label="接口协议"
              htmlFor="ai-settings-type"
              hint={isCustom ? "大多数兼容服务使用 OpenAI 兼容协议；官方 Anthropic API 请选择 anthropic。" : "由服务商预设决定。"}
            >
              <Select
                id="ai-settings-type"
                value={draft.type}
                onChange={(event) => setDraft((current) => ({ ...current, type: event.target.value as ClientAiConfigDraft["type"] }))}
                disabled={!isCustom}
              >
                <option value="openai-compatible">OpenAI 兼容（/chat/completions）</option>
                <option value="anthropic">Anthropic（/v1/messages）</option>
              </Select>
            </Field>
          </div>
        </section>

        <div className="h-px bg-line" />

        <section aria-labelledby="ai-client-key-heading">
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-[0.56rem] tracking-[0.16em] text-accent">02</span>
            <h2 id="ai-client-key-heading" className="font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-ink">
              API Key 与模型
            </h2>
          </div>
          <p className="mt-2 max-w-2xl text-[0.78rem] leading-6 text-muted">
            这里填写的是你自己的模型服务凭据。保存后只存在此浏览器；换浏览器或设备需要重新填写。
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Field
              label="API Key"
              htmlFor="ai-settings-api-key"
              error={errors.apiKey}
              hint="输入框默认隐藏内容；点击眼睛可以查看。"
              className="sm:col-span-2"
            >
              <PasswordInput
                id="ai-settings-api-key"
                value={draft.apiKey}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, apiKey: event.target.value }));
                  clearFieldError("apiKey");
                }}
                maxLength={500}
                placeholder="粘贴服务商后台创建的 API Key"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                leadingIcon={<KeyRound aria-hidden="true" />}
                invalid={Boolean(errors.apiKey)}
              />
            </Field>
            <Field label="模型 ID" htmlFor="ai-settings-model" error={errors.model} hint="必须与服务商实际提供的模型 ID 完全一致。">
              <Input
                id="ai-settings-model"
                list={modelListId}
                value={draft.model}
                onChange={(event) => changeModel(event.target.value)}
                maxLength={100}
                placeholder="例如 deepseek-chat"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                invalid={Boolean(errors.model)}
              />
              <datalist id={modelListId}>
                {activePreset.models.map((model) => (
                  <option key={model.id} value={model.id} label={model.label} />
                ))}
              </datalist>
            </Field>
            <Field label="模型显示名称" htmlFor="ai-settings-model-label" optional hint="只影响页面显示；留空时直接显示模型 ID。">
              <Input
                id="ai-settings-model-label"
                value={draft.modelLabel ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, modelLabel: event.target.value }))}
                maxLength={100}
                placeholder="例如 DeepSeek Chat"
                autoComplete="off"
              />
            </Field>
          </div>
        </section>

        {notice ? (
          <p
            role={notice.includes("无法") || notice.includes("没有允许") ? "alert" : "status"}
            className={cn(
              "rounded-[12px] border px-4 py-3 text-[0.78rem] leading-6",
              notice.includes("无法") || notice.includes("没有允许")
                ? "border-clay/25 bg-clay-wash text-clay"
                : "border-success/30 bg-success-wash text-ink-soft",
            )}
          >
            {notice}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <Button type="submit">
            <Save className="size-4" aria-hidden="true" />
            保存到当前浏览器
          </Button>
          {saved ? (
            <Button variant="ghost" type="button" onClick={() => setClearOpen(true)}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              清除配置
            </Button>
          ) : null}
          <span className="inline-flex items-center gap-2 text-[0.7rem] leading-5 text-muted">
            <LockKeyhole className="size-3.5" aria-hidden="true" />
            API Key 不会随账户同步
          </span>
        </div>
      </form>

      {!saved ? (
        <p className="text-[0.72rem] leading-6 text-muted">
          还没有浏览器本地配置。保存后，「AI 工作空间」会把你的模型列在模型选择器中，并标记为本地配置。服务端若另有模型配置，也会一并显示。
        </p>
      ) : null}

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="清除浏览器中的模型配置？"
        description="API Key、接口地址和模型信息会从当前浏览器移除。"
        footer={
          <>
            <Button variant="secondary" size="md" onClick={() => setClearOpen(false)}>
              保留配置
            </Button>
            <Button variant="primary" size="md" onClick={handleClear}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              确认清除
            </Button>
          </>
        }
      >
        <div className="px-5 py-5 sm:px-6">
          <p className="text-[0.8rem] leading-7 text-ink-soft">
            清除后，使用这个本地模型的对话将无法继续生成回答，除非重新填写配置。已经保存的对话记录不会删除。
          </p>
        </div>
      </Modal>
    </div>
  );
}
