// Every lead in the CRM for an administrator's phone, one page at a time. The phone keeps only the person's own working
// leads (all of them would be tens of thousands), so the lists of the whole team are made here: the same views and rules as
// the web's lead views (web/src/cwt/Views.jsx) and the app's own lists (LeadsView.java), with how many leads each holds.
import { PIPELINE } from "./pipeline.mjs";

const STEPS = PIPELINE.map((d) => d.name);
const FALLBACK = { Prospecting: "Requirement Discussion", Opportunity: "Interested Customer", "Quotation given": "Quotation Shared" };
const CUSTOMER = ["Advance Received", "Machine Dispatched", "Machine Delivered - Need to Start", "Won"];
const FIELDS = ["id", "name", "phone", "company", "city", "state", "stage", "deal", "disposition", "source", "createdAt"];
export const SORTS = ["active", "newest", "oldest", "name"];
export const PAGE = 50;

const statusOf = (l) => {
  if (!l.stage || l.stage === "New") return "New";
  if (STEPS.includes(l.deal)) return l.deal;
  if (l.stage === "Closed") return ["Won", "Lost"].includes(l.disposition) ? l.disposition : "New";
  return FALLBACK[l.stage] || "New";
};
const open = (l) => l.stage !== "Closed";
const VIEWS = {
  active: open, all: () => true,
  fresh: (l) => !l.stage || l.stage === "New",
  today: (l, f) => open(l) && f.assigned.has(l.id),
  neverPicked: (l, f) => { const c = f.calls.get(l.id); return open(l) && Boolean(c) && !c.answered; },
  discussion: (l) => l.stage === "Prospecting",
  interested: (l) => l.stage === "Opportunity",
  customer: (l, f, status) => Boolean(l.repeat) || CUSTOMER.includes(status),
  due: (l, f) => open(l) && f.due.has(l.id) && f.due.get(l.id) <= f.endOfDay,
  unassigned: (l) => open(l) && !l.owner,
  untouched: (l, f) => open(l) && !l.firstTouchAt && !f.calls.has(l.id),
};

// Reads the CRM once; `page` then answers any view, order and page from it. `read(kind)` gives a kind's records with
// people already joined; `tz` is the phone's offset from UTC in minutes, for what "today" is.
export function leadLists(read, me, tz = 330, now = Date.now()) {
  const day = (t) => Math.floor((t + tz * 60000) / 86400000), today = day(now);
  const at = (a) => Date.parse(a.occurredAt || a.createdAt) || 0;
  const f = { calls: new Map(), assigned: new Set(), due: new Map(), endOfDay: (today + 1) * 86400000 - tz * 60000 - 1 };
  const last = new Map();
  for (const a of read("activities")) {
    const t = at(a);
    if (t > (last.get(a.leadId) || 0)) last.set(a.leadId, t);
    if (a.type === "Call") { const c = f.calls.get(a.leadId) || { answered: 0 }; if (Number(a.duration) > 0) c.answered++; f.calls.set(a.leadId, c); }
    else if (a.type === "System" && t && day(t) === today && /assign/i.test(a.text || "")) f.assigned.add(a.leadId);
  }
  for (const t of read("tasks")) { const d = Date.parse(t.due); if (t.leadId && t.status !== "Done" && d && d < (f.due.get(t.leadId) || Infinity)) f.due.set(t.leadId, d); }
  const names = new Map(read("users").map((u) => [u.id, u.name || ""]));
  const leads = read("leads").filter((l) => !l.archived && !l.mergedInto);
  const counts = {}, inView = new Map(), bump = (id, l) => { counts[id] = (counts[id] || 0) + 1; if (!inView.has(id)) inView.set(id, []); inView.get(id).push(l); };
  for (const l of leads) {
    const made = Date.parse(l.createdAt) || 0;
    if (l.owner && made && day(made) === today) f.assigned.add(l.id);
    const status = statusOf(l);
    for (const [id, test] of Object.entries(VIEWS)) if (test(l, f, status)) bump(id, l);
    bump("st:" + status, l);
    if (l.owner === me) bump("mine", l);
  }
  const made = (l) => Date.parse(l.createdAt) || 0, active = (l) => last.get(l.id) || made(l);
  const order = { active: (a, b) => active(b) - active(a), newest: (a, b) => made(b) - made(a), oldest: (a, b) => made(a) - made(b), name: (a, b) => String(a.name || "").localeCompare(String(b.name || "")) };
  return (view, sort, page) => {
    const rows = [...(inView.get(view) || [])].sort((a, b) => order[sort](a, b) || String(a.id).localeCompare(String(b.id)));
    return {
      total: rows.length, counts, page, pageSize: PAGE,
      leads: rows.slice(page * PAGE, (page + 1) * PAGE).map((l) => ({
        ...Object.fromEntries(FIELDS.filter((k) => l[k] !== undefined && l[k] !== "" && l[k] !== null).map((k) => [k, l[k]])),
        status: statusOf(l), owner: l.owner || "", ownerName: l.owner ? names.get(l.owner) || "Someone else" : "",
        ...(f.due.has(l.id) ? { due: f.due.get(l.id) } : {}),
      })),
    };
  };
}
export const knownView = (id) => id === "mine" || id === "st:New" || Object.hasOwn(VIEWS, id) || (id.startsWith("st:") && STEPS.includes(id.slice(3)));
