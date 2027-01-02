import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findLeads } from "./lead-find.mjs";

const leads = [
  { id: "won", name: "Test Customer", phone: "+919000012345", owner: "u2", stage: "Closed", deal: "Won", city: "Bhopal", updatedAt: "2026-12-01" },
  { id: "mine", name: "My old lead", phone: "+919000000001", owner: "u1", stage: "Closed", disposition: "Lost", updatedAt: "2026-01-01" },
  { id: "gone", name: "Archived one", phone: "+919000000002", owner: "u1", stage: "New", archived: true },
  { id: "dup", name: "Second number", phone: "+919111100000", owner: "", stage: "New", mergedInto: "won" },
  { id: "free", name: "Nobody's", phone: "+919000000003", owner: "", stage: "New" },
];
const all = (k) => (k === "leads" ? leads : [{ id: "u1", name: "Asha" }, { id: "u2", name: "Bina" }]);
const ids = (r) => r.map((l) => l.id);
const member = { id: "u1", admin: false }, admin = { id: "u1", admin: true };

test("a number finds a colleague's Won lead, with who has it, however it is typed", () => {
  for (const q of ["9000012345", "90000 12345", "+91 90000-12345", "09000012345", "919000012345"]) assert.deepEqual(ids(findLeads(all, q, member)), ["won"], q);
  const [l] = findLeads(all, "9000012345", member);
  assert.deepEqual(l, { id: "won", name: "Test Customer", phone: "+919000012345", stage: "Won", owner: "Bina", mine: false, archived: false, canOpen: false });
});

test("an administrator may open it; a member may not, and is not told its city", () => {
  const [l] = findLeads(all, "9000012345", admin);
  assert.equal(l.canOpen, true);
  assert.equal(l.city, "Bhopal");
  assert.deepEqual(ids(findLeads(all, "bhopal", admin)), ["won"]);
  assert.deepEqual(findLeads(all, "bhopal", member), []);
});

test("own closed leads, unowned leads, merged numbers and archived leads are found; short searches are not run", () => {
  const [m] = findLeads(all, "9000000001", member);
  assert.deepEqual([m.mine, m.canOpen, m.stage], [true, true, "Lost"]);
  assert.equal(findLeads(all, "9000000003", member)[0].owner, "");
  assert.deepEqual(ids(findLeads(all, "9111100000", member)), ["won"]);
  assert.deepEqual([findLeads(all, "9000000002", member)[0].archived, findLeads(all, "9000000002", member)[0].canOpen], [true, false]);
  for (const q of ["", "90", "ab", "000000", "00000"]) assert.deepEqual(findLeads(all, q, admin), [], q);
});

test("the phone app's search route finds a colleague's closed lead for a signed-in member, and nobody else may ask", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "salesdesk-find-")), port = 3361;
  const base = `http://127.0.0.1:${port}`, device = `http://127.0.0.1:${port + 1}`;
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL(".", import.meta.url), stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CRM_DB: join(dir, "crm.sqlite"), PORT: String(port), MOBILE_PORT: String(port + 1), BIND_HOST: "127.0.0.1" },
  });
  let err = ""; child.stderr.on("data", (d) => (err += d));
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const done = once(child, "exit"); child.kill("SIGTERM"); await done; } await rm(dir, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => {
    let out = ""; const timer = setTimeout(() => reject(Error("server timeout: " + err)), 15000);
    child.stdout.on("data", (d) => { out += d; if (out.includes("Salesdesk CRM:") && out.includes("Device sync API:")) { clearTimeout(timer); resolve(); } });
    child.once("exit", (code) => { clearTimeout(timer); reject(Error(`server exited ${code}: ${err}`)); });
  });
  const call = async (origin, path, method = "GET", body, headers = {}) => {
    const r = await fetch(origin + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json(), cookie: r.headers.get("set-cookie") };
  };
  const users = (await call(base, "/api/state")).data.users.filter((u) => u.active), [boss, member] = users;
  const lead = await call(base, "/api/leads", "POST", { name: "Closed customer", phone: "919000077777", owner: boss.id, source: "Test", stage: "Closed", disposition: "Won" });
  assert.equal(lead.status, 200);
  const boot = await call(base, "/api/auth/bootstrap", "POST", { userId: boss.id, username: "boss@example.test", password: "boss-password-123", company: "Test" }, { Origin: base });
  assert.equal(boot.status, 200);
  const invited = await call(base, "/api/workspace/users", "POST", { userId: member.id, name: member.name, username: "m@example.test", role: "member" }, { Cookie: boot.cookie.split(";")[0], Origin: base });
  assert.equal(invited.status, 201);
  const token = decodeURIComponent(invited.data.setupUrl.split("#token=")[1]);
  assert.equal((await call(base, "/api/auth/reset", "POST", { token, password: "member-password-123" }, { Origin: base })).status, 200);
  const signIn = async (username, password) => ({ Authorization: "Bearer " + (await call(device, "/v1/login", "POST", { username, password, deviceId: randomUUID() })).data.token });
  const asMember = await signIn("m@example.test", "member-password-123"), asBoss = await signIn("boss@example.test", "boss-password-123");
  assert.ok(!(await call(device, "/v1/workspace", "GET", undefined, asMember)).data.leads.some((l) => l.id === lead.data.id), "the phone's own copy does not hold it");
  const found = await call(device, "/v1/find/" + encodeURIComponent("90000 77777"), "GET", undefined, asMember);
  assert.equal(found.status, 200);
  assert.deepEqual(found.data.leads.map((l) => [l.id, l.stage, l.owner, l.canOpen]), [[lead.data.id, "Won", boss.name, false]]);
  assert.equal((await call(device, "/v1/leads/" + lead.data.id, "GET", undefined, asMember)).status, 403);
  assert.equal((await call(device, "/v1/find/9000077777", "GET", undefined, asBoss)).data.leads[0].canOpen, true);
  assert.equal((await call(device, "/v1/leads/" + lead.data.id, "GET", undefined, asBoss)).status, 200);
  assert.equal((await call(device, "/v1/find/9000077777")).status, 401);
  // the administrator's phone can list everyone's leads; a member's cannot
  assert.equal((await call(device, "/v1/workspace", "GET", undefined, asBoss)).data.seesAllLeads, true);
  assert.equal((await call(device, "/v1/workspace", "GET", undefined, asMember)).data.seesAllLeads, false);
  const won = await call(device, "/v1/all-leads/330/" + encodeURIComponent("st:Won") + "/newest/0", "GET", undefined, asBoss);
  assert.equal(won.status, 200);
  assert.ok(won.data.leads.some((l) => l.id === lead.data.id && l.ownerName === boss.name));
  assert.equal((await call(device, "/v1/all-leads/330/all/newest/0", "GET", undefined, asMember)).status, 403);
  assert.equal((await call(device, "/v1/all-leads/330/all/newest/0")).status, 401);
  assert.equal((await call(device, "/v1/all-leads/330/constructor/newest/0", "GET", undefined, asBoss)).status, 400);
  assert.equal((await call(device, "/v1/find/%E0%A4%A", "GET", undefined, asMember)).status, 400);
});
