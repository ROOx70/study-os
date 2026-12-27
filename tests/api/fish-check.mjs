import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";

process.loadEnvFile("apps/api/.env");
const target = new URL(process.env.TEST_DATABASE_URL);
assert.equal(target.host, "127.0.0.1:3307");
assert.equal(target.pathname, "/study_os_test");
const db = new PrismaClient({ datasources: { db: { url: target.href } } });
const origin = "http://127.0.0.1:4173";

async function client() {
  const cookies = new Map();
  let token = "";
  async function request(path, body, status = 200, method = body ? "POST" : "GET") {
    const response = await fetch("http://127.0.0.1:3100/api/v1" + path, {
      method,
      headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": token,
        Cookie: [...cookies].map(([k, v]) => k + "=" + v).join("; ") },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    for (const raw of response.headers.getSetCookie()) {
      const pair = raw.split(";")[0];
      const i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const data = await response.json();
    assert.equal(response.status, status, path + " " + data.error?.code);
    return data;
  }
  token = (await request("/auth/csrf")).csrfToken;
  const username = "sp" + randomUUID().slice(0, 8);
  const password = "LocalTest12345";
  const { account } = await request("/auth/register", {
    username, email: username + "@example.test", password, confirmPassword: password,
  }, 201);
  const id = account.user.id;
  assert.ok(await db.user.findUnique({ where: { id } }), "API must use the test database");
  return { request, id };
}

try {
  const a = await client();
  const b = await client();
  const call = a.request;
  const state = await call("/fish");
  assert.equal(state.items.length, 20);
  const food = { itemId: "flakes", requestId: randomUUID() };
  await call("/fish/purchase", food, 409);
  await call("/fish/purchase", { ...food, price: 0 }, 400);
  await call("/fish/equip", { itemId: "crown", equipped: true }, 403);
  const { recordChange, lockAccount } = await import("../../apps/api/dist/modules/points/ledger.js");
  await db.$transaction(async tx => {
    await lockAccount(tx, a.id);
    await recordChange(tx, { kind: "adjustment", delta: 30, userId: a.id, requestId: randomUUID(), reason: "测试额度" });
  });
  await Promise.all([call("/fish/purchase", food), call("/fish/purchase", food)]);
  const crown = { itemId: "crown", requestId: randomUUID() };
  await Promise.all([call("/fish/purchase", crown), call("/fish/purchase", { ...crown, requestId: randomUUID() })]);
  const inventory = await call("/fish");
  assert.equal(inventory.balance, 16);
  assert.equal(inventory.inventory.flakes, 1);
  assert.equal(inventory.inventory.crown, 1);
  await b.request("/fish/equip", { itemId: "crown", equipped: true }, 403);
  const fed = await Promise.all([call("/fish/feed", food), call("/fish/feed", food)]);
  assert.equal(fed[1].fish.feeds, 1);
  assert.equal(fed[1].inventory.flakes, undefined);
  await call("/fish/feed", { ...food, requestId: randomUUID() }, 409);
  await call("/fish/feed", crown, 409);
  await call("/fish/equip", { itemId: "crown", equipped: true });
  await call("/fish", { name: "云朵", sound: true, animation: false, environment: "night" }, 200, "PATCH");
  const updated = await call("/fish");
  assert.equal(updated.equipment.head, "crown");
  assert.equal(updated.fish.name, "云朵");
  assert.equal(updated.fish.animation, false);
  assert.equal(updated.fish.sound, true);
  assert.equal(updated.fish.environment, "night");
  const removed = await call("/fish/equip", { itemId: "crown", equipped: false });
  assert.equal(removed.equipment.head, undefined);
  assert.equal(removed.inventory.crown, 1);
  const wallet = await call("/points");
  assert.equal(wallet.balance, 16);
  assert.equal(wallet.spent, 14);
  assert.equal((await call("/points/transactions")).rows.length, 3);
  assert.equal((await b.request("/fish")).balance, 0);
  console.log("PASS catalog, insufficient balance, duplicate purchase, feed, equip, ownership, settings and ledger");
} finally { await db.$disconnect(); }
