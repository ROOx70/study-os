import argon2 from "argon2";

const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, argonOptions);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHashPromise: Promise<string> | null = null;

export async function verifyPasswordOrDummy(hash: string | null, password: string): Promise<boolean> {
  if (hash) return verifyPassword(hash, password);
  dummyHashPromise ??= hashPassword("__study_os_dummy_password_for_timing_only__");
  const dummyHash = await dummyHashPromise;
  await verifyPassword(dummyHash, password);
  return false;
}

export function isStrongPassword(password: string): boolean {
  return (
    password.length >= 10 &&
    password.length <= 128 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password)
  );
}
