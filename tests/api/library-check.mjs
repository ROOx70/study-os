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
  const cats = await call("/library/categories");
  assert.equal(cats.length, 8);
  const category = await call("/library/categories", { name: "专题" });
  const input = { title: "笔记本", description: "描述", categoryId: category.id, color: "#ae2345", style: "classic" };
  await b.request("/library/notebooks", input, 404);
  const book = await call("/library/notebooks", input, 201);
  const book2 = await call("/library/notebooks", { ...input, title: "另一本" }, 201);
  const data = { title: "离线草稿", notebookId: book.id, body: [{ tag: "p", children: ["关键词", { tag: "strong", children: ["测试"] }] }] };
  const note = await call("/library/notes", data, 201);
  const path = "/library/notes/" + note.id;
  const save = { ...data, version: 1, saveId: randomUUID() };
  await b.request(path, undefined, 404);
  await b.request(path, save, 404, "PATCH");
  await b.request(path, undefined, 404, "DELETE");
  await b.request("/library/notebooks/" + book.id, undefined, 404);
  await call(path, { ...save, body: [{ tag: "script", children: [] }] }, 400, "PATCH");
  await call(path, { ...save, body: [{ tag: "a", href: "javascript:alert(1)", children: [] }] }, 400, "PATCH");
  const moved = { ...save, notebookId: book2.id };
  assert.equal((await call(path, moved, 200, "PATCH")).version, 2);
  assert.equal((await call(path, moved, 200, "PATCH")).version, 2);
  await call(path, { ...save, saveId: randomUUID() }, 409, "PATCH");
  const fresh = await call(path);
  assert.deepEqual(fresh.body, data.body);
  assert.equal(fresh.notebookId, book2.id);
  const search = await call("/library/notes?q=" + encodeURIComponent("关键词") + "&categoryId=" + category.id);
  assert.equal(search.items.length, 1);
  assert.equal(search.items[0].body, undefined);
  assert.equal((await b.request("/library/notes")).items.length, 0);
  await call(path, undefined, 200, "DELETE");
  await call(path, undefined, 404);
  await call(path + "/restore", {});
  const shelf = "/library/notebooks/" + book2.id;
  await call(shelf, undefined, 200, "DELETE");
  await call(path, undefined, 404);
  await call(shelf + "/restore", {});
  assert.deepEqual((await call(path)).body, data.body);
  console.log("PASS categories, isolation, invalid markup, save replay, conflict, move, search, trash and restore");
} finally { await db.$disconnect(); }
