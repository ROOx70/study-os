import nodemailer from "nodemailer";
import { config } from "../config";
import { AppError } from "./errors";

const transport = config.smtpConfigured
  ? nodemailer.createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      secure: config.SMTP_SECURE,
      auth: config.SMTP_USER
        ? {
            user: config.SMTP_USER,
            pass: config.SMTP_PASSWORD,
          }
        : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  : null;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return character;
    }
  });
}

function emailShell(title: string, body: string) {
  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + escapeHtml(title) + "</title></head>",
    '<body style="margin:0;background:#f4f0e6;color:#1c2521;font-family:Arial,Helvetica,sans-serif">',
    '<div style="max-width:560px;margin:0 auto;padding:36px 20px">',
    '<div style="background:#153f35;color:#f7f2e7;border-radius:18px 18px 0 0;padding:22px 28px;font-size:18px;font-weight:700;letter-spacing:.04em">STUDY OS</div>',
    '<div style="background:#fffdf8;border:1px solid #d8d1c2;border-top:0;border-radius:0 0 18px 18px;padding:30px 28px;line-height:1.8">',
    body,
    '<p style="margin:28px 0 0;color:#657069;font-size:12px;line-height:1.7">这是由 STUDY OS 自动发送的账户邮件。如果不是你本人发起，请忽略本邮件。</p>',
    "</div></div></body></html>",
  ].join("");
}

export async function sendMail(input: { to: string; subject: string; text: string; html: string }) {
  if (!transport) {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "邮件服务尚未配置，暂时无法发送邮件。");
  }

  await transport.sendMail({
    from: config.SMTP_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

export async function sendVerificationEmail(input: { to: string; username: string; link: string }) {
  const name = escapeHtml(input.username);
  const link = escapeHtml(input.link);
  await sendMail({
    to: input.to,
    subject: "验证你的 STUDY OS 邮箱",
    text: `你好，${input.username}：\n\n请在 24 小时内打开下面的链接验证邮箱：\n${input.link}\n\n如果不是你本人创建账户，请忽略本邮件。`,
    html: emailShell(
      "验证你的 STUDY OS 邮箱",
      `<p>你好，${name}：</p><p>请在 <strong>24 小时</strong>内点击下面的按钮验证邮箱：</p><p style="margin:24px 0"><a href="${link}" style="display:inline-block;background:#153f35;color:#f7f2e7;text-decoration:none;padding:12px 22px;border-radius:9px;font-weight:700">验证邮箱</a></p><p style="font-size:12px;color:#657069;word-break:break-all">如果按钮无法打开，请复制此链接到浏览器：<br>${link}</p>`,
    ),
  });
}

export async function sendPasswordResetEmail(input: { to: string; username: string; link: string }) {
  const name = escapeHtml(input.username);
  const link = escapeHtml(input.link);
  await sendMail({
    to: input.to,
    subject: "重置你的 STUDY OS 密码",
    text: `你好，${input.username}：\n\n请在 30 分钟内打开下面的链接重置密码：\n${input.link}\n\n如果不是你本人发起，请忽略本邮件，你的密码不会改变。`,
    html: emailShell(
      "重置你的 STUDY OS 密码",
      `<p>你好，${name}：</p><p>请在 <strong>30 分钟</strong>内点击下面的按钮重置密码：</p><p style="margin:24px 0"><a href="${link}" style="display:inline-block;background:#153b33;color:#f7f2e7;text-decoration:none;padding:12px 22px;border-radius:9px;font-weight:700">重置密码</a></p><p style="font-size:12px;color:#657069;word-break:break-all">如果按钮无法打开，请复制此链接到浏览器：<br>${link}</p><p>如果不是你本人发起，请忽略本邮件，你的密码不会改变。</p>`,
    ),
  });
}
