import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { lookupPhone, extensionOrigins, EXTENSION_ORIGIN } from "./extension-lookup.mjs";

const leads = {
  mine: { id: "mine", name: "Ravi", phone: "+919812345678", phoneKey: "919812345678", owner: "u1", stage: "New" },
  theirs: { id: "theirs", name: "Kumar", phone: "+919800000002", phoneKey: "919800000002", owner: "u2", deal: "Quotation Shared", stage: "Quotation given" },
  old: { id: "old", name: "Old", phone: "+919800000003", phoneKey: "919800000003", owner: "u1", mergedInto: "mine" },
};
const read = {
  leadByKey: (k) => Object.values(leads).find((l) => l.phoneKey === k) || null,
  lead: (id) => leads[id] || null,
  activities: () => [
    { id: "a1", type: "Note", text: "asked price", createdAt: "2026-12-01T10:00:00Z" },
    { id: "a2", type: "Call", text: "Phone sync", startedAt: Date.parse("2026-12-02T10:00:00Z") },
    { id: "a3", type: "Message", text: "hi", occurredAt: "2026-11-30T10:00:00Z" },
  ],
  tasks: () => [
    { id: "t1", title: "Call back", due: "2026-12-05T05:00:00Z", status: "Open", owner: "u1" },
    { id: "t2", title: "Done one", due: "2026-12-01T05:00:00Z", status: "Done", owner: "u1" },
    { id: "t3", title: "Someone else's", due: "2026-12-04T05:00:00Z", status: "Open", owner: "u2" },
  ],
  nameOf: (id) => ({ u1: "Priya", u2: "Balaji" })[id],
};
const member = { id: "u1", member: true, calls: true, messages: false, canCall: () => true };

test("a WhatsApp number in any form finds the lead, newest history first, the person's own open follow-ups", () => {
  for (const raw of ["98123 45678", "+91 98123-45678", "919812345678"]) {
    const r = lookupPhone(raw, member, read);
    assert.equal(r.found, true);
    assert.equal(r.lead.id, "mine");
    assert.equal(r.lead.ownerName, "Priya");
  }
  const r = lookupPhone("9812345678", member, read);
  assert.deepEqual(r.activities.map((a) => a.id), ["a2", "a1"], "messages hidden without messages.read, newest first");
  assert.deepEqual(r.tasks.map((t) => t.id), ["t1"]);
  assert.equal(r.canCall, true);
  assert.equal(lookupPhone("9800000003", member, read).lead.id, "mine", "a merged lead leads to the one kept");
});

test("a colleague's lead is shown by name and owner only; an unknown number is offered as a new lead", () => {
  const r = lookupPhone("9800000002", member, read);
  assert.deepEqual(r, { found: true, viewOnly: true, lead: { id: "theirs", name: "Kumar", phone: "+919800000002", stage: "Quotation Shared", archived: false, ownerName: "Balaji" } });
  const admin = lookupPhone("9800000002", { ...member, member: false }, read);
  assert.equal(admin.viewOnly, undefined);
  assert.equal(admin.tasks.length, 2);
  assert.deepEqual(lookupPhone("9000011111", member, read), { found: false, phone: "+919000011111", valid: true });
  assert.equal(lookupPhone("abc", member, read).valid, false);
});

test("only well-formed extension origins are accepted", () => {
  assert.deepEqual(extensionOrigins(""), [EXTENSION_ORIGIN]);
  assert.equal(extensionOrigins("chrome-extension://abcdefghijklmnopabcdefghijklmnop").length, 2);
  assert.throws(() => extensionOrigins("https://evil.example"));
});

test("over HTTP the extension can look a number up and add a lead; another site still cannot write", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "salesdesk-ext-"));
  const port = 3417;
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: new URL(".", import.meta.url),
    env: { ...process.env, CRM_DB: join(dir, "test.sqlite"), PORT: String(port), MOBILE_PORT: String(port + 1) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) { const exited = once(child, "exit"); child.kill("SIGTERM"); await exited; }
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    let out = "", err = "";
    const timer = setTimeout(() => reject(Error("Server timeout: " + err)), 15000);
    child.stderr.on("data", (d) => (err += d));
    child.stdout.on("data", (d) => { out += d; if (out.includes("Salesdesk CRM:")) { clearTimeout(timer); resolve(); } });
    child.once("exit", (code) => { clearTimeout(timer); reject(Error(`Server exited ${code}: ${err}`)); });
  });
  const api = async (path, method = "GET", body, origin) => {
    const r = await fetch(`http://127.0.0.1:${port}/api/${path}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(origin ? { Origin: origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, data: await r.json() };
  };
  assert.equal((await api("extension/lookup?phone=9876501234")).data.found, false);
  const evil = await api("leads", "POST", { name: "X", phone: "9876501234" }, "https://evil.example");
  assert.equal(evil.status, 403);
  const made = await api("leads", "POST", { name: "WhatsApp buyer", phone: "9876501234", source: "WhatsApp" }, EXTENSION_ORIGIN);
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const note = await api("activities", "POST", { leadId: made.data.id, type: "Note", text: "wants 2 machines" }, EXTENSION_ORIGIN);
  assert.equal(note.status, 200, JSON.stringify(note.data));
  const found = await api("extension/lookup?phone=%2B91%2098765%2001234");
  assert.equal(found.data.found, true);
  assert.equal(found.data.lead.id, made.data.id);
  assert.ok(found.data.activities.some((a) => a.text === "wants 2 machines"));
  const dup = await api("leads", "POST", { name: "Again", phone: "+919876501234" }, EXTENSION_ORIGIN);
  assert.equal(dup.status, 409);
});
