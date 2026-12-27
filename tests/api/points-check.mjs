import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { rewardUnits } from "../../apps/api/dist/modules/points/scoring.js";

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

async function checkPoints({ request, id }, other) {
  for (let n = 0; n < 15; n++) assert.equal(rewardUnits(n, n), null);
  const expected = [0,0,0,0,0,0,0,0,8,9,10,11,24,26,28,30];
  expected.forEach((units, n) => assert.equal(rewardUnits(15, n), units));
  const subject = await db.subject.findFirstOrThrow({ where: { userId: id } });
  await request("/points/groups", {}, 400);
  for (let i = 0; i < 16; i++) {
    const type = ["single_choice", "multiple_choice", "true_false", "fill_blank"][i % 4];
    const choices = { options: [{ key: "A", content: "甲" }, { key: "B", content: "乙" }, { key: "C", content: "丙" }] };
    const fields = type === "fill_blank" ? { acceptedAnswers: ["正确"] } :
      { ...(type === "true_false" ? {} : choices), correctKeys: type === "multiple_choice" ? ["A", "B"] : ["A"] };
    await request("/questions", { subjectId: subject.id, type, stem: "测试题 " + i, ...fields }, 201);
  }
  await request("/questions", { subjectId: subject.id, type: "short_answer", stem: "自评", referenceAnswer: "自评" }, 201);
  let balance = 0;
  for (const n of [15,12,11,8,7,0]) {
    const [first, second] = await Promise.all([request("/points/groups", {}), request("/points/groups", {})]);
    assert.equal(first.sessionId, second.sessionId);
    const path = "/practice/sessions/" + first.sessionId;
    const { session } = await request(path);
    assert.equal(session.items.length, 15);
    assert.equal(new Set(session.items.map(i => i.question.id)).size, 15);
    assert.ok(session.items.every(i => !i.question.correctKeys && !i.question.acceptedAnswers && i.question.type !== "short_answer"));
    await other.request(path, undefined, 404);
    const submit = (i, correct = i < n, status = 200, extra = {}) => {
      const item = session.items[i];
      const type = item.question.type;
      const answer = type === "fill_blank" ? (correct ? "正确" : "错误") :
        !correct ? ["B"] : type === "multiple_choice" ? ["A","B"] : ["A"];
      return request(path + "/items/" + item.id + "/submit", { answer, ...extra }, status);
    };
    await submit(0, true, 400, { correctCount: 15, reward: 99 });
    await Promise.all([submit(0), submit(0), submit(1)]);
    for (let i = 2; i < 14; i++) await submit(i);
    const refreshed = (await request(path)).session;
    assert.equal(refreshed.progress.answered, 14);
    assert.equal(refreshed.points.reward, null);
    assert.equal((await request("/points")).balance, balance);
    assert.equal((await request("/points/groups", {})).sessionId, first.sessionId);
    await submit(14); // Discard the response, then retry the same operation.
    const replay = await submit(14);
    await submit(14, !(14 < n), 409);
    assert.equal(replay.session.points.reward, expected[n]);
    assert.equal(replay.session.correctCount, n);
    assert.equal(replay.session.wrongCount, 15-n);
    balance += expected[n];
    const wallet = await request("/points");
    assert.equal(wallet.balance, balance);
    assert.equal(wallet.earned, balance);
    assert.equal(wallet.active, null);
    const rows = await db.pointsTransaction.findMany({ where: { groupId: session.points.groupId } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].after - rows[0].before, expected[n]);
    for (const item of session.items.slice(n)) {
      assert.ok(await db.wrongQuestion.findFirst({ where: { userId: id, questionId: item.question.id } }));
    }
    console.log("PASS", n + "/15", expected[n]/2, "SP");
  }
  const ordinary = (await request("/practice/sessions", { mode: "random", count: 1, questionType: "single_choice" }, 201)).session;
  await request("/practice/sessions/" + ordinary.id + "/items/" + ordinary.items[0].id + "/submit", { answer: ["A"] });
  assert.equal((await request("/points")).balance, balance);
  assert.equal((await request("/points/transactions")).rows.length, 6);
  assert.equal((await other.request("/points")).balance, 0);
  console.log("PASS ordinary practice, ledger, ownership, duplicate and concurrent submissions");
}

try {
  const first = await client();
  const other = await client();
  await checkPoints(first, other);
} finally {
  await db.$disconnect();
}
