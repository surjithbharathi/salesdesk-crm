import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { createIntegrations } from "./integrations.mjs";
import { createCrmMcp, fit, toolError } from "./crm-mcp.mjs";
import { createMcpAnalytics, productCategory, PRODUCT_INTERESTS } from "./mcp-analytics.mjs";
import { PIPELINE } from "./pipeline.mjs";

const NOW = Date.parse("2026-12-04T12:00:00+05:30");
const ago = (days, h = 0) => new Date(NOW - days * 86400000 - h * 3600000).toISOString();
const ALL = ["leads:read", "reports:read", "insights:read", "leads:edit", "leads:assign", "tasks:write"];

function fixture({ scopes = ALL, extraLeads = 0, verdicts = null } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE auth_accounts(user_id TEXT,role TEXT); INSERT INTO auth_accounts VALUES('owner','admin'); CREATE TABLE records(kind TEXT,id TEXT,body TEXT,PRIMARY KEY(kind,id));");
  db.exec("CREATE TABLE erp_docs(kind TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, modified TEXT, body TEXT NOT NULL, PRIMARY KEY(kind, name)); CREATE TABLE marketplace_enquiries(source TEXT,id TEXT,at INTEGER,status TEXT,lead_id TEXT,body TEXT); CREATE TABLE blocked_numbers(phone TEXT PRIMARY KEY,name TEXT,by TEXT,at TEXT); CREATE TABLE call_ai_jobs(recording_id TEXT PRIMARY KEY, lead_id TEXT, status TEXT, body BLOB);");
  const get = (kind, id) => { if (id == null) return null; const r = db.prepare("SELECT body FROM records WHERE kind=? AND id=?").get(kind, id); return r ? JSON.parse(r.body) : null; };
  const put = (kind, v) => db.prepare("INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body").run(kind, v.id, JSON.stringify(v));
  const all = (kind) => db.prepare("SELECT body FROM records WHERE kind=?").all(kind).map((r) => JSON.parse(r.body));
  const stamp = (v) => ({ ...v, id: randomUUID(), createdAt: new Date(NOW).toISOString(), updatedAt: new Date(NOW).toISOString() });
  const tx = (fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };
  const log = (leadId, type, text, extra = {}) => { const a = stamp({ leadId, type, text, ...extra }); put("activities", a); return a; };
  const validate = (kind, p, old = {}) => {
    const v = { ...old, ...p };
    if (kind === "leads" && "deal" in p) { const s = PIPELINE.find((x) => x.name === p.deal); v.stage = s.stage; v.disposition = s.disposition; }
    if (kind === "leads" && (v.disposition === "Lost" || v.deal === "Lost") && old.id && old.deal !== "Lost" && !p.lostReason) throw Object.assign(Error("Choose why this lead was lost"), { status: 400 });
    return v;
  };
  // the same shape as server.mjs saveRecord: validate, save, history lines with the acting user
  const saveRecord = (kind, id, p, identity, via) => {
    const old = id ? get(kind, id) : null, v = validate(kind, p, old || {}), rec = id ? { ...v, updatedAt: new Date(NOW + 1000).toISOString() } : stamp(v);
    put(kind, rec);
    const note = (text) => log(kind === "leads" ? rec.id : rec.leadId, "System", text, { userId: identity.user.id });
    if (kind === "leads" && old && (old.deal || "") !== (rec.deal || "")) note(`Pipeline step changed: ${old.deal || "none"} → ${rec.deal}`);
    if (kind === "leads" && old && (old.owner || "") !== (rec.owner || "")) note(`Owner changed: ${get("users", old.owner)?.name || "nobody"} → ${get("users", rec.owner)?.name} · reason: changed by ${identity.user.name} ${via}`);
    if (kind === "tasks" && rec.leadId) note(`Task ${rec.status === "Done" ? "completed" : old ? "updated" : "scheduled"}: ${rec.title}`);
    return rec;
  };
  for (const [id, name] of [["owner", "Surjith"], ["bala", "Bala"], ["priya", "Priya"], ["sathiya", "Sathiya"]]) put("users", { id, name, role: id === "owner" ? "Manager" : "Sales representative", active: true });
  put("workflows", { id: "wf1", enabled: true, trigger: "lead_created", conditions: [{ field: "language", op: "in", value: ["Tamil", "Malayalam"] }], actions: [{ type: "assign", to: "round_robin", users: ["sathiya"] }] });
  db.exec("CREATE TABLE mobile_devices(id TEXT, token_hash TEXT, body TEXT)");
  const lead = (id, extra) => put("leads", { id, name: "Customer " + id, phone: "+9198765" + id.padStart(5, "0").slice(-5), stage: "New", createdAt: ago(3), updatedAt: ago(3), ...extra });
  // IndiaMART direct enquiry, won and invoiced (Tamil Nadu, rotary chekku)
  lead("1", { source: "IndiaMART", owner: "sathiya", state: "Tamil Nadu", language: "Tamil", product: "Rotary Oil Chekku Machine", marketplace: { source: "indiamart", id: "IM1", type: "Direct enquiry", pincode: "641001" }, firstTouchAt: ago(3, -0.5), deal: "Won", stage: "Closed", disposition: "Won", createdAt: ago(3) });
  db.prepare("INSERT INTO marketplace_enquiries VALUES(?,?,?,?,?,?)").run("indiamart", "IM1", NOW - 3 * 86400000, "new lead", "1", JSON.stringify({ id: "IM1", type: "Direct enquiry", product: "Rotary Oil Chekku Machine", message: "Need 2 HP rotary chekku price", city: "Coimbatore", state: "Tamil Nadu", pincode: "641001" }));
  db.prepare("INSERT INTO erp_docs VALUES(?,?,?,?,?)").run("Quotation", "QTN-1", "9876500001", "2026-12-02", JSON.stringify({ grand_total: 150000, status: "Ordered", docstatus: 1, transaction_date: "2026-12-02" }));
  db.prepare("INSERT INTO erp_docs VALUES(?,?,?,?,?)").run("Sales Invoice", "SINV-1", "9876500001", "2026-12-03", JSON.stringify({ grand_total: 148000, status: "Paid", docstatus: 1, posting_date: "2026-12-03", outstanding_amount: 0 }));
  put("activities", { id: "a1", leadId: "1", type: "System", text: "Pipeline step changed: none → Quotation Shared", userId: "sathiya", createdAt: ago(2) });
  put("activities", { id: "a2", leadId: "1", type: "System", text: "Pipeline step changed: Quotation Shared → Won", userId: "sathiya", createdAt: ago(1) });
  put("mobileCalls", { id: "c1", leadId: "1", phone: "919876500001", direction: "Outgoing", duration: 240, startedAt: NOW - 3 * 86400000 + 1800000, deviceId: "dev-s", recordingId: "r1" });
  put("messages", { id: "m1", leadId: "1", direction: "Outgoing", text: "Price list attached", occurredAt: ago(2), userId: "sathiya" });
  // IndiaMART BuyLead, lost on price
  lead("2", { source: "IndiaMART", owner: "priya", state: "Andhra Pradesh", language: "Telugu", product: "Mini Oil Expeller 3 HP", marketplace: { source: "indiamart", id: "IM2", type: "Buy-lead" }, deal: "Lost", stage: "Closed", disposition: "Lost", lostReason: "Price / Budget Issue", createdAt: ago(5), firstTouchAt: ago(4) });
  // Google Ads lead, untouched, unassigned, older (previous period)
  lead("3", { source: "Google Ads", state: "Karnataka", createdAt: ago(40) });
  lead("4", { source: "Website", owner: "bala", createdAt: ago(1), product: "oil filter press" });
  put("tasks", { id: "t1", leadId: "4", owner: "bala", title: "Call back", status: "Open", due: ago(1) });
  put("tasks", { id: "t2", leadId: "2", owner: "priya", title: "Send quote", status: "Done", due: ago(2), updatedAt: ago(2) });
  put("activities", { id: "a3", leadId: "4", type: "Note", text: "imported note", createdAt: ago(1) }); // no actor: unattributed
  put("mobileCalls", { id: "c2", leadId: "4", phone: "919876500004", direction: "Missed", duration: 0, startedAt: NOW - 86400000, deviceId: "dev-b" });
  db.prepare("INSERT INTO mobile_devices VALUES(?,?,?)").run("dev-s", "x", JSON.stringify({ id: "dev-s", owner: "sathiya" }));
  db.prepare("INSERT INTO mobile_devices VALUES(?,?,?)").run("dev-b", "x", JSON.stringify({ id: "dev-b", owner: "bala" }));
  db.prepare("INSERT INTO call_ai_jobs VALUES('r1','1','complete',NULL)").run();
  for (let i = 0; i < extraLeads; i++) put("leads", { id: "x" + i, name: "Bulk " + i, phone: "+91" + String(7000000000 + i), source: ["IndiaMART", "Website", "Google Ads", "WhatsApp"][i % 4], owner: ["bala", "priya", "sathiya", ""][i % 4], state: ["Tamil Nadu", "Kerala", "Andhra Pradesh"][i % 3], stage: "New", product: i % 2 ? "rotary chekku" : "oil expeller 5hp", createdAt: ago(i % 60), updatedAt: ago(i % 60), ...(i % 7 === 0 ? { deal: "Won", disposition: "Won", stage: "Closed" } : {}) });
  const identity = { user: { id: "owner", role: "admin" } };
  const integrations = createIntegrations({ db, all, get, put, stamp, validate, tx, log, bad: (m, s = 400) => { throw Object.assign(Error(m), { status: s }); } });
  const key = integrations.issue(identity, { name: "Claude", scopes: [...new Set(["leads:read", ...scopes])] });
  const analytics = createMcpAnalytics({ db, all, get, put, tx, log, stamp, saveRecord, verdicts, now: () => NOW,
    deviceOwners: () => new Map(db.prepare("SELECT body FROM mobile_devices").all().map((r) => JSON.parse(r.body)).map((d) => [d.id, d.owner])),
    spokenOf: (id) => (id === "r1" ? { summary: "Customer asked 2 HP rotary price, wants delivery to Coimbatore", transcript: "rotary chekku 2 HP price enna" } : null),
    blockedNumbers: () => new Set(db.prepare("SELECT phone FROM blocked_numbers").all().map((r) => r.phone)) });
  const logs = [];
  const mcp = createCrmMcp({ db, authorize: integrations.authenticate, all, get, put, validate, tx, log, analytics, now: () => NOW, logCall: (e) => logs.push(e) });
  const header = "Bearer " + key.token;
  const call = (name, args = {}) => mcp.call(header, name, args);
  const rpc = async (name, args = {}) => (await mcp.rpc(header, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).result;
  return { db, get, mcp, call, rpc, logs, header };
}

test("meta_get lists stages in funnel order, the reps with their languages, sources and the timezone", async () => {
  const f = fixture();
  const meta = await f.call("meta_get");
  assert.equal(meta.timezone, "Asia/Kolkata");
  assert.deepEqual(meta.stages.slice(0, 2).map((s) => s.name), ["New", "Interested Customer"]);
  assert.ok(meta.stages.find((s) => s.name === "Won").won && meta.stages.find((s) => s.name === "Lost").lost);
  for (const n of ["Bala", "Priya", "Sathiya"]) assert.ok(meta.users.some((u) => u.name === n));
  assert.deepEqual(meta.users.find((u) => u.id === "sathiya").languages, ["Tamil", "Malayalam"]);
  assert.ok(meta.sources.some((s) => s.value === "IndiaMART" && s.leads === 2));
  assert.ok(meta.subSources.some((s) => s.value === "IndiaMART / BuyLead"));
  assert.deepEqual(meta.productCategories, PRODUCT_INTERESTS);
});

test("leads_search filters by source, sub-source, product and follow-ups; masks phones on request", async () => {
  const f = fixture();
  const im = await f.call("leads_search", { source: "IndiaMART" });
  assert.equal(im.total, 2); assert.equal(im.range.defaulted, true);
  const direct = await f.call("leads_search", { source: "indiamart", subSource: "Direct enquiry", fields: ["all"] });
  assert.equal(direct.total, 1);
  const row = direct.leads[0];
  assert.equal(row.productInterest, "chekku_rotary"); assert.equal(row.indiamartQueryId, "IM1"); assert.match(row.enquiryMessage, /2 HP rotary/);
  assert.equal(row.erpStatus, "invoiced"); assert.equal(row.erpInvoicedValue, 148000); assert.equal(row.callCount, 1); assert.equal(row.lastCallOutcome, "connected");
  assert.match(row.createdAt, /\+05:30$/);
  assert.equal((await f.call("leads_search", { hasFollowupDue: "overdue" })).leads[0].id, "4");
  assert.equal((await f.call("leads_search", { owner: "unassigned", createdFrom: "2026-10-01" })).leads[0].id, "3");
  assert.equal((await f.call("leads_search", { query: "2 hp rotary" })).total, 1);
  const masked = await f.call("leads_search", { leadIds: ["1"], maskPhones: true });
  assert.ok(!masked.leads[0].phone.includes("98765000"));
  await assert.rejects(() => f.call("leads_search", { owner: "nobody" }), /Unknown owner/);
  await assert.rejects(() => f.call("leads_search", { bogus: 1 }), /Unknown argument/);
});

test("leads_aggregate groups by week with the previous period, and by state × product", async () => {
  const f = fixture();
  const weekly = await f.call("leads_aggregate", { source: "IndiaMART", groupBy: "week", metrics: ["wonCount", "lostCount", "conversionRate", "erpInvoicedValue"], compareTo: "previous_period" });
  assert.equal(weekly.totals.count, 2); assert.equal(weekly.totals.wonCount, 1); assert.equal(weekly.totals.erpInvoicedValue, 148000);
  assert.ok(weekly.previousPeriod && weekly.change.count);
  assert.ok(weekly.groups.every((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.week)));
  const two = await f.call("leads_aggregate", { source: "IndiaMART", groupBy: ["state", "productInterest"] });
  assert.deepEqual(two.groups.map((g) => [g.state, g.productInterest]).sort(), [["Andhra Pradesh", "expeller_small"], ["Tamil Nadu", "chekku_rotary"]]);
  const byOwner = await f.call("leads_aggregate", { groupBy: "owner", metrics: ["uncontactedCount", "medianFirstResponseMinutes"] });
  assert.ok(byOwner.groups.find((g) => g.owner === "Sathiya" && g.ownerId === "sathiya"));
});

test("funnel_get counts each stage reached, conversion and lost reasons", async () => {
  const f = fixture();
  const fun = await f.call("funnel_get", { source: "IndiaMART" });
  const s = Object.fromEntries(fun.stages.map((x) => [x.stage, x]));
  assert.equal(s.New.reached, 2); assert.equal(s.Contacted.reached, 2); assert.equal(s["Quotation Shared"].reached, 1); assert.equal(s.Won.reached, 1);
  assert.equal(fun.dropOff[0].topLostReasons[0].reason, "Price / Budget Issue");
});

test("team_report covers every rep and keeps unattributed work apart", async () => {
  const f = fixture();
  const r = await f.call("team_report", {});
  const by = Object.fromEntries(r.reps.map((x) => [x.rep.name, x]));
  for (const n of ["Bala", "Priya", "Sathiya"]) assert.ok(by[n], n);
  assert.equal(by.Sathiya.calls, 1); assert.equal(by.Sathiya.wins, 1); assert.equal(by.Sathiya.whatsappSent, 1); assert.equal(by.Sathiya.erpQuotations, 1);
  assert.equal(by.Bala.calls, 1); assert.equal(by.Bala.connectedCalls, 0); assert.equal(by.Bala.followupsMissed, 1);
  assert.ok(r.unattributed.activities >= 1);
  assert.equal(by.Bala.notes, 0); // the note without an actor is not given to the lead owner
});

test("lead_timeline shows calls with AI summary, WhatsApp, stage moves and ERPNext documents", async () => {
  const f = fixture();
  const t = await f.call("lead_timeline", { leadId: "1" });
  const types = t.events.map((e) => e.type);
  for (const k of ["created", "enquiry", "call", "whatsapp", "stage_change", "erp"]) assert.ok(types.includes(k), k);
  assert.match(t.events.find((e) => e.type === "call").aiSummary, /rotary/);
  assert.equal(t.erp.status, "invoiced");
  assert.deepEqual(t.events.map((e) => e.at), [...t.events.map((e) => e.at)].sort());
});

test("calls_list, call_stats, followups_list, activities_list and transcripts_search", async () => {
  const f = fixture();
  assert.equal((await f.call("calls_list", { answered: true })).total, 1);
  const stats = await f.call("call_stats", { from: "2026-11-27", to: "2026-12-04" });
  assert.equal(stats.perRepTotals.Bala.missedNotReturned, 1);
  assert.equal(stats.rows.find((r) => r.rep?.name === "Sathiya").withAIAnalysis, 1);
  const fu = await f.call("followups_list", {});
  assert.equal(fu.counts.overdue, 1); assert.equal(fu.followups[0].lead.id, "4");
  const acts = await f.call("activities_list", { type: "stage_change" });
  assert.ok(acts.activities.every((a) => a.actor?.id === "sathiya"));
  const unattributed = await f.call("activities_list", { type: "note" });
  assert.equal(unattributed.activities[0].actor, null);
  const hits = await f.call("transcripts_search", { query: "2 HP rotary" });
  assert.equal(hits.matches[0].leadId, "1");
});

test("lead_update: dry run saves nothing; confirmed run saves, logs history with the user and writes the audit", async () => {
  const f = fixture();
  const before = f.get("leads", "4");
  const dry = await f.call("lead_update", { leadId: "4", changes: { stage: "Quotation Shared", tags: ["hot"], productInterest: "filter_press" } });
  assert.equal(dry.dryRun, true); assert.deepEqual(dry.wouldChange.changes.deal, { before: null, after: "Quotation Shared" });
  assert.deepEqual(f.get("leads", "4"), before);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM mcp_audit").get().n, 0);
  await assert.rejects(() => f.call("lead_update", { leadId: "4", changes: { stage: "Quotation Shared", tags: ["hot"], productInterest: "filter_press" }, dryRun: false, confirmToken: "wrong" }), /token/);
  await assert.rejects(() => f.call("lead_update", { leadId: "4", changes: { stage: "Won" }, dryRun: false, confirmToken: dry.confirmToken }), /token/); // different change
  const done = await f.call("lead_update", { leadId: "4", changes: { stage: "Quotation Shared", tags: ["hot"], productInterest: "filter_press" }, dryRun: false, confirmToken: dry.confirmToken });
  assert.equal(done.saved, true);
  const after = f.get("leads", "4");
  assert.equal(after.deal, "Quotation Shared"); assert.equal(after.stage, "Quotation given"); assert.deepEqual(after.tags, ["hot"]);
  const audit = f.db.prepare("SELECT * FROM mcp_audit").all();
  assert.equal(audit.length, 1); assert.equal(audit[0].actor, "claude-mcp"); assert.equal(audit[0].user_id, "owner"); assert.match(audit[0].diff, /Quotation Shared/);
  assert.ok(f.db.prepare("SELECT body FROM records WHERE kind='activities'").all().some((r) => /Pipeline step changed: none → Quotation Shared/.test(r.body) && /"userId":"owner"/.test(r.body)));
  // the same token cannot be used twice: the lead changed
  await assert.rejects(() => f.call("lead_update", { leadId: "4", changes: { stage: "Quotation Shared", tags: ["hot"], productInterest: "filter_press" }, dryRun: false, confirmToken: dry.confirmToken }), /token/);
  await assert.rejects(() => f.call("lead_update", { leadId: "4", changes: { stage: "Lost" } }), /lostReason/);
});

test("a read-only connection sees no write tools and cannot change anything", async () => {
  const f = fixture({ scopes: ["leads:read", "reports:read", "insights:read"] });
  const list = (await f.mcp.rpc(f.header, { jsonrpc: "2.0", id: 1, method: "tools/list" })).result.tools.map((t) => t.name);
  for (const w of ["lead_update", "leads_bulk_assign", "note_add", "followup_create", "lead_create", "spend_set"]) assert.ok(!list.includes(w), w);
  assert.ok(list.includes("leads_aggregate"));
  const r = await f.rpc("lead_update", { leadId: "4", changes: { stage: "Won" } });
  assert.equal(r.isError, true); assert.equal(r.structuredContent.error.code, "forbidden");
  const ownerChange = fixture({ scopes: ["leads:read", "leads:edit"] });
  await assert.rejects(() => ownerChange.call("lead_update", { leadId: "4", changes: { owner: "priya" } }), /leads:assign/);
});

test("bulk assign, notes, follow-ups, lead create with dedupe, and spend with ROI", async () => {
  const f = fixture();
  const confirm = async (tool, args) => { const d = await f.call(tool, args); assert.equal(d.dryRun, true); return f.call(tool, { ...args, dryRun: false, confirmToken: d.confirmToken }); };
  const bulk = await confirm("leads_bulk_assign", { leadIds: ["3", "4"], owner: "priya" });
  assert.equal(bulk.assigned, 2); assert.equal(f.get("leads", "3").owner, "priya");
  await confirm("note_add", { leadId: "3", text: "Wants 5 HP expeller" });
  const fu = await confirm("followup_create", { leadId: "3", due: "2026-12-06T11:00" });
  assert.equal(f.get("tasks", fu.taskId).due, "2026-12-06T05:30:00.000Z");
  await confirm("followup_complete", { taskId: fu.taskId, result: "Called" });
  assert.equal(f.get("tasks", fu.taskId).status, "Done");
  const dup = await f.call("lead_create", { name: "Again", phone: "98765 00001" });
  assert.equal(dup.existing, true); assert.equal(dup.lead.id, "1");
  f.db.prepare("INSERT INTO blocked_numbers VALUES('9000000001','spam','x','y')").run();
  await assert.rejects(() => f.call("lead_create", { name: "Spam", phone: "+91 90000 00001" }), /blocked/);
  const made = await confirm("lead_create", { name: "New Mill", phone: "9123456789", source: "Trade fair", productInterest: "chekku_wooden" });
  assert.equal(f.get("leads", made.leadId).source, "Trade fair");
  await confirm("spend_set", { source: "IndiaMART", month: "2026-12", amount: 50000 });
  const roi = await f.call("source_roi", {});
  const im = roi.sources.find((s) => s.source === "IndiaMART");
  assert.equal(im.spend, 50000); assert.equal(im.costPerLead, 25000); assert.equal(im.costPerWin, 50000); assert.equal(im.erpInvoicedValue, 148000); assert.equal(im.roiPct, 196);
  assert.ok(roi.spendMissingFor.includes("Website"));
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM mcp_audit").get().n, 6); // one audit row per confirmed write
});

test("errors are JSON with code, message and hint; every call is logged with personal data masked", async () => {
  const f = fixture();
  const r = await f.rpc("lead_timeline", { leadId: "missing" });
  assert.equal(r.isError, true); assert.deepEqual(Object.keys(r.structuredContent.error), ["code", "message", "hint"]); assert.equal(r.structuredContent.error.code, "not_found");
  await f.rpc("leads_search", { query: "Customer 1" });
  const entry = f.logs.at(-1);
  assert.equal(entry.mcp, "leads_search"); assert.equal(entry.args.query, "[10 chars]"); assert.ok(entry.ms >= 0 && entry.bytes > 0);
  assert.equal(toolError(Error("boom")).error.code, "internal_error");
  const big = fit({ rows: Array.from({ length: 5000 }, (_, i) => ({ i, text: "x".repeat(100) })) });
  assert.ok(big.text.length <= 100000); assert.equal(big.value.truncated, true);
});

test("product categories come from the product name and message", () => {
  assert.equal(productCategory("Wooden Cold Press Oil Machine (Marachekku)"), "chekku_wooden");
  assert.equal(productCategory("Rotary Chekku"), "chekku_rotary");
  assert.equal(productCategory("Oil Expeller", "need 15 hp commercial"), "expeller_large");
  assert.equal(productCategory("Mini oil expeller 3 hp"), "expeller_small");
  assert.equal(productCategory("Oil Filter Press"), "filter_press");
  assert.equal(productCategory("Oil bottle filling machine"), "oil_filling");
  assert.equal(productCategory("Flour mill"), "other");
  assert.equal(productCategory(""), "");
});

test("reports on 27,000 leads answer in under 3 seconds", async () => {
  const f = fixture({ extraLeads: 27000 });
  let t = Date.now();
  const r = await f.call("leads_aggregate", { source: "IndiaMART", groupBy: "week", compareTo: "previous_period" });
  assert.ok(Date.now() - t < 3000, `aggregate took ${Date.now() - t} ms`);
  assert.ok(r.totals.count > 3000);
  t = Date.now();
  await f.call("leads_aggregate", { groupBy: ["state", "productInterest"] });
  await f.call("funnel_get", { source: "IndiaMART" });
  await f.call("team_report", {});
  await f.call("leads_search", { query: "Bulk 26999" });
  assert.ok(Date.now() - t < 3000, `four more reports took ${Date.now() - t} ms`);
});

// verdicts as lead-verdict.mjs gives them: lead 1 genuine and won, lead 2 genuine but lost on price (rep chose another
// reason), lead 4 not genuine (job seeker), lead 3 without a verdict
function verdictStub() {
  const map = new Map([
    ["1", { by: "ai", quality: "genuine", notGenuineReason: "", blocker: "", lostReasonFromCalls: "", interest: "high", objections: ["delivery_time"], competitor: "", summary: "Bought a rotary chekku.", evidence: [{ recordingId: "r1", quote: "2 HP rotary price enna", verified: true }] }],
    ["2", { by: "ai", quality: "genuine", notGenuineReason: "", blocker: "finance_loan", lostReasonFromCalls: "Finance Not Approved", interest: "medium", objections: ["price", "loan_finance"], competitor: "Kumar Engg", summary: "Loan was refused.", evidence: [{ recordingId: null, quote: "loan kidaikala", verified: false }] }],
    ["4", { by: "ai", quality: "not_genuine", notGenuineReason: "job_seeker", blocker: "", lostReasonFromCalls: "No Need", interest: "none", objections: [], competitor: "", summary: "Asked for a job.", evidence: [] }],
  ]);
  const queued = [];
  return { queued, verdicts: () => map, get: (id) => map.get(id) || null, state: (id) => (map.has(id) ? { status: "complete" } : null), enqueueMany: (ids) => queued.push(...ids),
    status: () => ({ aiConfigured: true, queued: queued.length, complete: map.size, failed: 0, dailyLimit: 3000 }) };
}

test("lead_quality_report: genuine vs not genuine per source with reasons, coverage and cost per genuine lead", async () => {
  const f = fixture({ verdicts: verdictStub() });
  await f.call("spend_set", { source: "IndiaMART", month: "2026-12", amount: 30000, dryRun: false, confirmToken: (await f.call("spend_set", { source: "IndiaMART", month: "2026-12", amount: 30000 })).confirmToken });
  const r = await f.call("lead_quality_report", { createdFrom: "2026-10-01" });
  const g = Object.fromEntries(r.groups.map((x) => [x.sourceDetail, x]));
  assert.equal(g["IndiaMART / Direct enquiry"].genuine, 1); assert.equal(g["IndiaMART / BuyLead"].blockers.finance_loan, 1);
  assert.equal(g.Website.notGenuine, 1); assert.deepEqual(g.Website.notGenuineReasons, { job_seeker: 1 });
  assert.equal(g["Google Ads"].withVerdict, 0); assert.equal(g["Google Ads"].coveragePct, 0);
  assert.equal(r.totals.genuine, 2); assert.equal(r.totals.notGenuine, 1);
  assert.equal(g["IndiaMART / BuyLead"].examples.finance_loan[0].quote, "loan kidaikala");
  const bySource = await f.call("lead_quality_report", { createdFrom: "2026-10-01", groupBy: "source" });
  const im = bySource.groups.find((x) => x.source === "IndiaMART");
  assert.equal(im.spend, 30000); assert.equal(im.costPerGenuineLead, 15000);
  // aiQuality works in leads_aggregate too
  const agg = await f.call("leads_aggregate", { createdFrom: "2026-10-01", groupBy: "aiQuality" });
  assert.deepEqual(Object.fromEntries(agg.groups.map((x) => [x.aiQuality, x.count])), { genuine: 2, not_genuine: 1, "(none)": 1 });
  // the private verdict object never reaches a search row
  assert.ok(!("_verdict" in (await f.call("leads_search", { leadIds: ["2"], fields: ["all"] })).leads[0]));
});

test("loss_analysis sets the reason from the calls beside the rep's reason; quotes need insights:read", async () => {
  const f = fixture({ verdicts: verdictStub() });
  const r = await f.call("loss_analysis", { createdFrom: "2026-10-01" });
  assert.equal(r.lost, 1); assert.deepEqual(r.byCalls, { "Finance Not Approved": 1 }); assert.deepEqual(r.byRep, { "Price / Budget Issue": 1 });
  assert.equal(r.agreementPct, 0); assert.equal(r.disagreements[0].leadId, "2"); assert.equal(r.disagreements[0].callsShow, "Finance Not Approved");
  assert.deepEqual(r.competitors, { "Kumar Engg": 1 }); assert.equal(r.objections.loan_finance, 1);
  const noInsights = fixture({ verdicts: verdictStub(), scopes: ["leads:read", "reports:read"] });
  assert.equal((await noInsights.call("loss_analysis", { createdFrom: "2026-10-01" })).disagreements[0].quote, undefined);
  const o = await f.call("objections_report", { createdFrom: "2026-10-01" });
  assert.equal(o.leadsReadByAI, 3); assert.equal(o.objections.price, 1);
  const one = await f.call("lead_verdict_get", { leadId: "2" });
  assert.equal(one.verdict.blocker, "finance_loan"); assert.equal(one.repLostReason, "Price / Budget Issue");
});

test("verdicts_run queues only leads without a verdict, after a dry run", async () => {
  const stub = verdictStub(), f = fixture({ verdicts: stub, scopes: [...ALL, "transcription:run"] });
  const dry = await f.call("verdicts_run", { createdFrom: "2026-10-01" });
  assert.equal(dry.wouldChange.toQueue, 1); assert.equal(dry.wouldChange.alreadyHaveVerdict, 3); assert.equal(stub.queued.length, 0);
  const done = await f.call("verdicts_run", { createdFrom: "2026-10-01", dryRun: false, confirmToken: dry.confirmToken });
  assert.equal(done.queued, 1); assert.deepEqual(stub.queued, ["3"]);
  await assert.rejects(() => fixture({ verdicts: stub }).call("verdicts_run", {}), /scope/);
  await assert.rejects(() => fixture().call("lead_verdict_get", { leadId: "1" }), /not set up/);
});
