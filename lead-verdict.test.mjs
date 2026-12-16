import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createLeadVerdicts, evidenceOf, parseVerdict, LOST_FROM } from "./lead-verdict.mjs";
import { LOST_REASONS } from "./mcp-analytics.mjs";

const NOW = Date.parse("2026-12-04T12:00:00+05:30");
const lead = { id: "L1", name: "Murugan", source: "IndiaMART", createdAt: "2026-11-20T05:00:00Z", product: "Rotary Chekku", state: "Tamil Nadu", deal: "Lost", lostReason: "No Need", marketplace: { type: "Direct enquiry", message: "need rotary chekku price" } };
const spoken = { R1: { summary: "Customer wants 2 HP rotary chekku, budget 1 lakh, said price is too high.", transcript: "Customer: விலை ரொம்ப அதிகம் சார், ஒரு லட்சம் தான் budget. Staff: EMI option இருக்கு." } };

test("evidence labels the recorded calls and counts unanswered ones", () => {
  const ev = evidenceOf({ lead, spokenOf: (id) => spoken[id] || null,
    calls: [{ direction: "Missed", duration: 0, startedAt: NOW - 3 * 86400000 }, { direction: "Outgoing", duration: 180, startedAt: NOW - 2 * 86400000, recordingId: "R1" }],
    messages: [{ direction: "Incoming", text: "send price list", occurredAt: "2026-11-21T05:00:00Z" }] });
  assert.deepEqual(ev.labels, { C1: "R1" });
  assert.equal(ev.callCount, 2); assert.equal(ev.answered, 1); assert.equal(ev.hasWords, true);
  assert.match(ev.text, /rep's lost reason: No Need/); assert.match(ev.text, /\[C1 \|/); assert.match(ev.text, /customer\] send price list/);
});

test("the AI answer keeps only allowed values and checks quotes against the calls", () => {
  const ev = evidenceOf({ lead, calls: [{ direction: "Outgoing", duration: 180, startedAt: NOW, recordingId: "R1" }], spokenOf: (id) => spoken[id] });
  const v = parseVerdict("```json\n" + JSON.stringify({ quality: "genuine", notGenuineReason: "spam", blocker: "price_or_budget", interest: "medium", objections: ["price", "made_up"], competitor: "Sri Murugan Industries",
    requirement: { product: "rotary chekku", capacity: "2 HP", budget: "1 lakh", timeline: "", use: "business" },
    evidence: [{ call: "C1", quote: "விலை ரொம்ப அதிகம் சார்" }, { call: "C1", quote: "customer said he will buy tomorrow" }], summary: "Genuine buyer; price too high.", confidence: "high" }) + "\n```", ev);
  assert.equal(v.quality, "genuine"); assert.equal(v.notGenuineReason, ""); assert.equal(v.blocker, "price_or_budget");
  assert.equal(v.lostReasonFromCalls, "Price / Budget Issue");
  assert.deepEqual(v.objections, ["price"]);
  assert.equal(v.evidence[0].recordingId, "R1"); assert.equal(v.evidence[0].verified, true);
  assert.equal(v.evidence[1].verified, false); // not in the call text: marked, never trusted
  const bad = parseVerdict(JSON.stringify({ quality: "not_genuine", notGenuineReason: "job_seeker", blocker: "price_or_budget" }), ev);
  assert.equal(bad.blocker, ""); assert.equal(bad.lostReasonFromCalls, "No Need");
  assert.equal(parseVerdict(JSON.stringify({ quality: "excellent" }), ev).quality, "unclear");
  assert.throws(() => parseVerdict("I think the lead is good", ev), /not valid JSON/);
  for (const r of Object.values(LOST_FROM)) assert.ok(LOST_REASONS.includes(r), r);
});

function setup({ answer, dailyLimit = 100, iq = { provider: "openai", model: "gpt-x", key: "k" } } = {}) {
  const db = new DatabaseSync(":memory:"), records = { leads: [lead, { id: "L2", name: "No answer", source: "Website", createdAt: "2026-11-25T05:00:00Z" }, { id: "L3", name: "Quiet", source: "Website" }],
    mobileCalls: [{ id: "c1", leadId: "L1", direction: "Outgoing", duration: 180, startedAt: NOW, recordingId: "R1" }, { id: "c2", leadId: "L2", direction: "Missed", duration: 0, startedAt: NOW }],
    messages: [], activities: [], users: [] };
  const requests = [];
  const fetcher = async (url, init) => { requests.push({ url, body: JSON.parse(init.body) }); const content = typeof answer === "function" ? answer() : answer; return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }); };
  const callAI = { iqConfig: () => iq, spokenOf: (id) => spoken[id] || null, crypt: { seal: (aad, v) => Buffer.from(aad + "|" + JSON.stringify(v)), open: (aad, b) => { const s = Buffer.from(b).toString(); assert.ok(s.startsWith(aad + "|"), "wrong record"); return JSON.parse(s.slice(aad.length + 1)); } } };
  const v = createLeadVerdicts({ db, all: (k) => records[k] || [], get: (k, id) => (records[k] || []).find((r) => r.id === id) || null, callAI, fetcher, now: () => NOW, dailyLimit, interval: 0 });
  return { db, v, requests, records };
}
const GOOD = JSON.stringify({ quality: "genuine", blocker: "price_or_budget", interest: "medium", objections: ["price"], evidence: [{ call: "C1", quote: "ஒரு லட்சம் தான் budget" }], summary: "Price too high", confidence: "high" });

test("queued leads get a verdict; nothing new said means no second AI request", async () => {
  const { v, requests, db } = setup({ answer: GOOD });
  v.enqueueMany(["L1", "L2", "L3"], "test");
  await v.tick(); await v.tick();
  assert.equal(requests.length, 1, "only L1 had words to read");
  assert.match(requests[0].body.messages[0].content, /only one JSON object/i);
  assert.match(requests[0].body.messages[1].content, /ஒரு லட்சம்/);
  const one = v.get("L1");
  assert.equal(one.by, "ai"); assert.equal(one.blocker, "price_or_budget"); assert.equal(one.evidence[0].verified, true); assert.equal(one.model, "openai:gpt-x");
  assert.equal(v.get("L2").by, "rules"); assert.equal(v.get("L2").blocker, "not_reachable"); assert.equal(v.get("L2").lostReasonFromCalls, "No Response After Multiple Attempts");
  assert.equal(v.get("L3").blocker, ""); assert.match(v.get("L3").summary, /No call/);
  // the body is stored sealed for its own lead only
  assert.ok(!String(db.prepare("SELECT body FROM lead_verdicts WHERE lead_id='L1'").get().body).includes("L2|"));
  v.enqueue("L1", "again"); await v.tick();
  assert.equal(requests.length, 1, "same evidence: the old verdict is kept");
  assert.equal(v.status().complete, 3); assert.equal(v.status().aiRequestsLast24h, 1);
});

test("bad AI answers fail the lead without a verdict; the daily limit and a missing model stop requests", async () => {
  const a = setup({ answer: "sorry" }); a.v.enqueue("L1"); await a.v.tick();
  assert.equal(a.v.state("L1").status, "error"); assert.match(a.v.state("L1").error, /JSON/); assert.equal(a.v.get("L1"), null);
  const b = setup({ answer: GOOD, dailyLimit: 0 }); b.v.enqueue("L1"); await b.v.tick();
  assert.equal(b.requests.length, 0); assert.equal(b.v.state("L1").status, "queued");
  const c = setup({ answer: GOOD, iq: null }); c.v.enqueue("L1"); await c.v.tick();
  assert.equal(c.requests.length, 0); assert.equal(c.v.status().aiConfigured, false);
});
