// ถ่ายภาพหน้าจอสำหรับคู่มือ: node --no-warnings dev/manual-shots.mjs → public/manual-img/
// รันโค้ดจริงกับฐานจำลองในหน่วยความจำ ชื่อทั้งหมดเป็นชื่อสมมติ — ห้ามถ่ายหน้า "แฟ้ม PA รายบุคคล" (มีชื่อครูจริงในโค้ด)
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { ensureEvaluationSessions, tokenHash, randomToken, SESSION_COOKIE } from "../src/evaluation/session-link.js";
import { starterTemplates } from "../src/evaluation/templates.js";
import { openBrowser, serve, assetsFrom, memoryD1, DESKTOP } from "./manual-shots-lib.mjs";

const PUB = new URL("../public", import.meta.url).pathname, PORT = 8803, BASE = `http://localhost:${PORT}`;
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,password_hash TEXT,password_salt TEXT,full_name TEXT,role TEXT,status TEXT DEFAULT 'active',session_version INTEGER DEFAULT 1);
  CREATE TABLE personnel_records(id INTEGER PRIMARY KEY,user_id INTEGER UNIQUE,full_name TEXT,position TEXT DEFAULT 'ครู',academic_rank TEXT,status TEXT DEFAULT 'active');
  CREATE TABLE personnel_accounts(user_id INTEGER PRIMARY KEY,personnel_id INTEGER REFERENCES personnel_records(id));
  CREATE TABLE department_staff(department TEXT,personnel_id INTEGER,is_head INTEGER,PRIMARY KEY(department,personnel_id));
  INSERT INTO users(id,email,password_hash,password_salt,full_name,role) VALUES (1,'a@t','x','x','ผู้ดูแลตัวอย่าง','superadmin'),(2,'b@t','x','x','ครูตัวอย่าง หนึ่ง','teacher'),
    (3,'c@t','x','x','กรรมการตัวอย่าง หนึ่ง','teacher'),(4,'d@t','x','x','กรรมการตัวอย่าง สอง','executive'),(5,'e@t','x','x','กรรมการตัวอย่าง สาม','teacher'),(6,'f@t','x','x','ครูตัวอย่าง สอง','teacher');
  INSERT INTO personnel_records(id,user_id,full_name) SELECT id,id,full_name FROM users; INSERT INTO personnel_accounts SELECT id,id FROM users;`);
const env = { DB: memoryD1(db), JWT_SECRET: "local-manual-shots-only", ASSETS: assetsFrom(PUB) };
const cookieFor = async (user) => { await ensureEvaluationSessions(env); const t = randomToken(); await env.DB.prepare("INSERT INTO evaluation_login_sessions(session_hash,user_id,session_version,expires_at) VALUES(?,?,1,?)").bind(await tokenHash(t), user, Math.floor(Date.now() / 1000) + 604800).run(); return t; };
const ORIGIN = "https://evaluate.banpadengschool.ac.th";
// คุกกี้จริงใช้ได้เฉพาะ https จึงใช้ชื่อ "shots" ในเบราว์เซอร์แล้วแปลงที่เซิร์ฟเวอร์จำลอง
const call = async (path, method = "GET", body, user = 1) => { const r = await worker.fetch(new Request(`${ORIGIN}/api/evaluation/${path}`, { method, headers: { "Content-Type": "application/json", Cookie: `${SESSION_COOKIE}=${await cookieFor(user)}` }, body: body && JSON.stringify(body) }), env, {}); const d = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(d)); return d; };
await call("permissions");
db.exec("INSERT INTO department_staff VALUES('personnel',3,1),('academic',5,1)");
const tpl = (await call("templates", "POST", { ...starterTemplates[0], verified: true, confirm_reference: true })).id;
const mk = async (person, title) => (await call("cases", "POST", { template_id: tpl, personnel_id: person, title, fiscal_year: 2570, cycle: 1, start_date: "2026-10-01", end_date: "2027-09-30", rank: "ครู", challenge: "พัฒนาทักษะการอ่านของผู้เรียน" })).id;
const id = await mk(2, "ประเมิน PA ปี 2570"); await mk(6, "ประเมิน PA ปี 2570");
for (const user_id of [3, 4, 5]) await call(`cases/${id}/assignments`, "POST", { user_id });
const server = await serve((r, c) => { const u = new URL(r.url); return worker.fetch(new Request(ORIGIN + u.pathname + u.search, { method: r.method, headers: Object.fromEntries([...r.headers].filter(([k]) => k !== "origin" && !k.startsWith("sec-")).map(([k, x]) => [k, k === "cookie" ? x.replace("shots=", SESSION_COOKIE + "=") : x])), body: r.body, duplex: "half" }), env, c); }, PORT);
const b = await openBrowser(`${PUB}/manual-img`);
const open = async (user, vp) => { const p = await b.page(vp, [{ name: "shots", value: await cookieFor(user), url: BASE }]); await p.goto(`${BASE}/evaluate`); await p.waitForTimeout(1200); return p; };
let p = await open(1, DESKTOP); await p.click("#newCase"); await p.waitForTimeout(700); await p.selectOption("#person", { label: "ครูตัวอย่าง หนึ่ง" });
await b.shot(p, "create", ["#person", "#caseTemplate", "#fiscalYear", "#startDate"], { clipTo: "#caseDialog" });
const detail = async (user, vp = DESKTOP) => { const q = await open(user, vp); await q.click("[data-case]:has-text('ครูตัวอย่าง หนึ่ง')"); await q.waitForTimeout(700); return q; };
p = await detail(1); await p.locator("#openRound").evaluate((e) => e.scrollIntoView({ block: "end" }));
await b.shot(p, "committee", ["#assignmentType", "#assignmentUser", "#openRound"], { clipTo: "#detailDialog" });
await call(`cases/${id}/open`, "POST", {});
p = await detail(3); await p.check('input[name="workload"][value="met"]');
for (const i of [0, 1, 2]) await p.locator(".score-options").nth(i).locator("label").nth(2).click();
await p.locator("#ballotForm").evaluate((e) => e.scrollIntoView({ block: "start" }));
await b.shot(p, "score", [".workload", p.locator(".score-options").first().locator("label").nth(2)], { clipTo: "#detailDialog" });
const send = p.locator('#ballotForm button[value="submit"]'); await send.evaluate((e) => e.scrollIntoView({ block: "end" }));
await b.shot(p, "score-send", ["#ballotStrengths", p.locator('#ballotForm button[value="draft"]'), send], { clipTo: "#detailDialog" });
for (const u of [3, 4, 5]) { const d = await call("cases/" + id, "GET", undefined, u); await call(`cases/${id}/ballot`, "PUT", { scores: Object.fromEntries(d.case.rubric.items.map((i) => [i.id, Math.max(i.min, i.max - (u % 2))])), extras: { workload: "met" }, revision: d.mine.revision, submit: true }, u); }
p = await detail(4); await p.locator("#publishResult").evaluate((e) => e.scrollIntoView({ block: "end" })); await b.shot(p, "publish", ["#publishResult"], { clipTo: "#detailDialog" });
await b.close(); server.close();
