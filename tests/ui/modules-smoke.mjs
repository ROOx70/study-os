import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import path from "node:path";
const base = "http://127.0.0.1:4173";
const edge = process.env.STUDY_OS_EDGE ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const profile = path.resolve("test-artifacts", "browser-" + randomUUID());
const child = spawn(edge, ["--headless=new", "--disable-gpu", "--no-first-run", "--mute-audio",
  "--remote-debugging-port=9344", "--user-data-dir=" + profile, "about:blank"], { windowsHide: true, stdio: "ignore" });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(fn, name) {
  for (let i = 0; i < 100; i++) {
    try { const result = await fn(); if (result) return result; } catch {}
    await delay(120);
  }
  throw Error("timeout: " + name);
}
let socket;
try {
  const target = await wait(async () => (await (await fetch("http://127.0.0.1:9344/json/list")).json()).find(t => t.type === "page"), "browser");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(resolve => socket.onopen = resolve);
  const requests = new Map();
  let id = 0;
  socket.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id) { requests.get(msg.id)?.(msg.result); requests.delete(msg.id); }
  };
  function send(method, params = {}) {
    return new Promise(resolve => {
      requests.set(++id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const response = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? "UI error");
    return response.result.value;
  }
  async function expect(condition, name) {
    await wait(() => evaluate(condition), name);
    console.log("PASS", name);
  }
  const go = async route => {
    await send("Page.navigate", { url: base + route });
    await delay(500);
  };
  await send("Page.enable");
  await send("Network.enable");
  await go("/login");
  await expect("!!document.querySelector('form')", "login page");
  const user = "ui" + randomUUID().slice(0, 8);
  await evaluate(`(async () => {
    const token = (await (await fetch('/api/v1/auth/csrf')).json()).csrfToken;
    const response = await fetch('/api/v1/auth/register', {method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':token},
      body:JSON.stringify({username:'${user}',email:'${user}@example.test',password:'LocalTest12345',confirmPassword:'LocalTest12345'})});
    if (!response.ok) throw Error('registration failed');
  })()`);
  await go("/app/library");
  await expect("!!document.querySelector('.shelves')", "shelf");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('新建笔记本')).click()");
  await expect("!!document.querySelector('.book-form select option')", "categories");
  await evaluate("document.querySelector('.book-form input[name=title]').value='课堂笔记';document.querySelector('.book-form').requestSubmit()");
  await expect("!!document.querySelector('.spine')", "book created");
  await evaluate("document.querySelector('.spine').click()");
  await expect("!!document.querySelector('.book-intro')", "open book");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('新建笔记')).click()");
  await expect("!!document.querySelector('.note-body')", "editor");
  await evaluate("document.querySelector('.note-body').focus();document.execCommand('insertText',false,'中文笔记')");
  await expect("document.body.innerText.includes('待保存') || document.body.innerText.includes('保存中')", "draft queued");
  await expect("document.body.innerText.includes('已保存')", "autosave");
  await send("Network.emulateNetworkConditions", {offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await evaluate("document.execCommand('insertText',false,'离线内容')");
  await expect("document.body.innerText.includes('离线')", "offline draft");
  await send("Network.emulateNetworkConditions", {offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await expect("document.body.innerText.includes('已保存')", "online recovery");
  const url = await evaluate("location.pathname");
  await go(url);
  await expect("document.querySelector('.note-body')?.innerText.includes('离线内容')", "reload after save");
  await go("/app/points");
  await expect("document.body.innerText.includes('开始 15 题练习')", "points center");
  await evaluate(`(async () => {
    const csrf = (await (await fetch('/api/v1/auth/csrf')).json()).csrfToken;
    const subject = (await (await fetch('/api/v1/subjects')).json()).subjects[0];
    for(let i=0; i<15; i++) {
      const result = await fetch('/api/v1/questions',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
        body:JSON.stringify({type:'fill_blank',stem:'练习'+i,subjectId:subject.id,acceptedAnswers:['正确']})});
      if(!result.ok) throw Error('question seed failed');
    }
    Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('开始 15 题练习')).click();
  })()`);
  await expect("location.pathname.includes('/practice/session/') && document.body.innerText.includes('积分练习')", "point practice");
  await expect("document.body.innerText.includes('快速记笔记')", "practice shortcut");
  const practiceUrl = await evaluate("location.pathname");
  await evaluate(`(async () => {
    const csrf = (await (await fetch('/api/v1/auth/csrf')).json()).csrfToken;
    const root = '/api/v1' + location.pathname.replace('/app/practice/session/', '/practice/sessions/');
    const session = (await (await fetch(root)).json()).session;
    for(const item of session.items.slice(0,14)){
      const response = await fetch(root+'/items/'+item.id+'/submit',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({answer:'正确'})});
      if(!response.ok) throw Error('answer failed');
    }
  })()`);
  await go(practiceUrl);
  await expect("document.body.innerText.includes('答对 14')", "refresh during session");
  await send("Network.emulateNetworkConditions", {offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await evaluate("window.dispatchEvent(new Event('offline'))");
  await delay(400);
  await send("Network.emulateNetworkConditions", {offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await expect("document.body.innerText.includes('答对 14')", "practice reconnect");
  await evaluate(`(async () => {
    const csrf = (await (await fetch('/api/v1/auth/csrf')).json()).csrfToken;
    const root = '/api/v1' + location.pathname.replace('/app/practice/session/', '/practice/sessions/');
    const session = (await (await fetch(root)).json()).session;
    await fetch(root+'/items/'+session.items[14].id+'/submit',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({answer:'正确'})});
  })()`);
  await go(practiceUrl);
  await expect("document.body.innerText.includes('本组获得 15 SP')", "settlement");
  await go("/app/fish");
  await expect("!!document.querySelector('.fish-art')", "fish");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('购买')).click()");
  await expect("document.body.innerText.includes('已放入背包')", "purchase");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='背包').click()");
  await expect("document.body.innerText.includes('普通鱼食')", "bag");
  await evaluate("Array.from(document.querySelectorAll('button')).filter(b=>b.textContent==='喂食').pop().click()");
  await expect("document.body.innerText.includes('喂食 1 次')", "feed");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='休息').click()");
  await expect("!!document.querySelector('.sleep')", "sleep");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='游一圈').click()");
  await expect("!!document.querySelector('.swim')", "swim");
  await evaluate("document.querySelector('input[type=checkbox]').click()");
  await expect("!document.querySelector('.fish-track').classList.contains('swim')", "animation off");
  await go("/app");
  await expect("!document.querySelector('.fish-art') && !!document.querySelector('a[href*=library]')", "navigation links without home fish preview");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  for (const route of ["/app/library", url, "/app/points", "/app/fish", "/app"]) {
    await go(route);
    await expect("!!document.querySelector('h1')", route);
    await delay(400);
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"), route + " overflow");
  }
  console.log("PASS mobile width");
} finally {
  socket?.close();
  child.kill();
}
