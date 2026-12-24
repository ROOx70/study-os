import { z } from "zod";
import { ALLOWED_TIMEZONES } from "../../config";
import { parseDateOnly } from "../../lib/time";

export const newPasswordSchema = z
  .string()
  .min(10, "密码至少需要 10 位。")
  .max(128, "密码最多 128 位。")
  .regex(/[A-Za-z]/, "密码需要包含字母。")
  .regex(/\d/, "密码需要包含数字。");

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "用户名需为 3–20 位。")
  .max(20, "用户名最多 20 位。")
  .regex(/^[A-Za-z0-9_\u4e00-\u9fff]+$/, "用户名只能包含中文、字母、数字和下划线。");

export const emailSchema = z
  .string()
  .trim()
  .min(1, "请输入邮箱地址。")
  .max(254, "邮箱地址过长。")
  .refine((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), "请输入有效的邮箱地址。")
  .transform((value) => value.toLowerCase());

export const registerSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "请再次输入密码。"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "两次输入的密码不一致。",
  });

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "请输入用户名或邮箱。").max(254, "用户名或邮箱过长。"),
  password: z.string().min(1, "请输入密码。").max(128, "密码过长。"),
  rememberMe: z.boolean().optional().default(false),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "请输入当前密码。").max(128, "密码过长。"),
    newPassword: newPasswordSchema,
    confirmNewPassword: z.string().min(1, "请再次输入新密码。"),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "两次输入的新密码不一致。",
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20, "重置令牌无效。").max(256, "重置令牌无效。"),
    newPassword: newPasswordSchema,
    confirmNewPassword: z.string().min(1, "请再次输入新密码。"),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "两次输入的新密码不一致。",
  });

export const emailTokenSchema = z.object({
  token: z.string().min(20, "验证令牌无效。").max(256, "验证令牌无效。"),
});

export const profileUpdateSchema = z
  .object({
    nickname: z.string().trim().max(30, "昵称最多 30 个字符。").optional(),
    bio: z.string().trim().max(300, "个人简介最多 300 个字符。").optional(),
    goal: z.string().trim().max(500, "学习目标最多 500 个字符。").optional(),
    examName: z.string().trim().max(80, "考试名称最多 80 个字符。").optional(),
    examDate: z
      .string()
      .refine((value) => value === "" || parseDateOnly(value) !== null, "请选择有效的考试日期。")
      .optional(),
    timezone: z.enum(ALLOWED_TIMEZONES, { error: "请选择支持的时区。" }).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "没有需要更新的资料。" });

const learningPreferenceSchema = z
  .object({
    defaultSubject: z.enum(["", "chinese", "math", "english", "computer"], { error: "请选择有效的默认科目。" }),
    dailyGoalMinutes: z.number().int("请输入整数分钟。").min(0, "每日目标不能小于 0。").max(720, "每日目标不能超过 720 分钟。"),
  })
  .partial();

export const preferencesUpdateSchema = z
  .object({
    theme: z.enum(["light", "dark", "system"], { error: "请选择有效的主题。" }).optional(),
    fontSize: z.enum(["md", "lg", "xl"], { error: "请选择有效的字号。" }).optional(),
    density: z.enum(["comfortable", "compact"], { error: "请选择有效的页面密度。" }).optional(),
    learning: learningPreferenceSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: "没有需要更新的偏好。" });

export const sessionIdSchema = z.string().regex(/^[0-9a-f-]{36}$/i, "会话编号无效。");
