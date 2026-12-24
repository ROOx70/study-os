import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const apiRoot = path.resolve(__dirname, "..");
const envFile = path.join(apiRoot, ".env");

if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const booleanFromString = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_ORIGINS: z.string().min(1, "APP_ORIGINS is required"),
  APP_BASE_URL: z.string().min(1, "APP_BASE_URL is required"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  TOKEN_PEPPER: z
    .string()
    .regex(/^[0-9a-fA-F]{64,}$/, "TOKEN_PEPPER must be at least 64 hexadecimal characters"),
  COOKIE_SECURE: booleanFromString,
  UPLOAD_DIR: z.string().min(1).default("var/uploads"),
  EMAIL_VERIFICATION_REQUIRED: booleanFromString,
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: booleanFromString,
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  SMTP_FROM: z.string().default("STUDY OS <no-reply@study-os.local>"),
  AI_PROVIDERS_JSON: z.string().default(""),
  AI_CLIENT_ALLOWED_HOSTS: z.string().default(""),
  SEARCH_API_KEY: z.string().default(""),
  SEARCH_API_URL: z.string().url().default("https://api.tavily.com"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid API configuration: ${details}`);
}

const env = parsed.data;
const appOrigins = env.APP_ORIGINS.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const appBaseUrl = env.APP_BASE_URL.replace(/\/+$/, "");

let appBaseOrigin: string;
try {
  appBaseOrigin = new URL(appBaseUrl).origin;
} catch {
  throw new Error("APP_BASE_URL must be an absolute http(s) URL");
}

if (!appOrigins.includes(appBaseOrigin)) {
  throw new Error("APP_BASE_URL origin must be included in APP_ORIGINS");
}

const smtpConfigured = Boolean(env.SMTP_HOST.trim() && env.SMTP_FROM.trim());

if (env.NODE_ENV === "production" && !env.COOKIE_SECURE) {
  throw new Error("COOKIE_SECURE must be true in production");
}

if (env.EMAIL_VERIFICATION_REQUIRED && !smtpConfigured) {
  throw new Error("EMAIL_VERIFICATION_REQUIRED cannot be enabled without SMTP configuration");
}

const projectRoot = path.resolve(__dirname, "../../..");

export const config = {
  ...env,
  appBaseUrl,
  appOrigins,
  smtpConfigured,
  aiProvidersJson: env.AI_PROVIDERS_JSON,
  aiClientAllowedHosts: env.AI_CLIENT_ALLOWED_HOSTS.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean),
  searchApiKey: env.SEARCH_API_KEY,
  searchApiUrl: env.SEARCH_API_URL.replace(/\/+$/, ""),
  uploadRoot: path.resolve(projectRoot, env.UPLOAD_DIR),
};

export const SESSION_COOKIE_NAME = "studyos_session";
export const CSRF_COOKIE_NAME = "studyos_csrf";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const REMEMBER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export const ALLOWED_TIMEZONES = [
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Tokyo",
  "Europe/London",
  "America/New_York",
  "UTC",
] as const;
