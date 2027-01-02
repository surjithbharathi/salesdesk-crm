import test from "node:test";
import assert from "node:assert/strict";
import { leadLists, knownView, PAGE } from "./lead-lists.mjs";

const now = Date.parse("2026-11-10T10:00:00Z"), iso = (h) => new Date(now - h * 3600000).toISOString();
const data = {
  users: [{ id: "u1", name: "Asha" }, { id: "u2", name: "Bina" }],
  leads: [
    { id: "a", name: "Zed", owner: "u2", stage: "New", createdAt: iso(1) },
    { id: "b", name: "Amy", owner: "u1", stage: "Opportunity", createdAt: iso(500), firstTouchAt: iso(400) },
    { id: "c", name: "Won one", owner: "u2", stage: "Closed", deal: "Won", createdAt: iso(900) },
    { id: "d", name: "Free", owner: "", stage: "New", createdAt: iso(300) },
    { id: "x", name: "Archived", owner: "u2", stage: "New", archived: true, createdAt: iso(1) },
    { id: "y", name: "Merged", owner: "u2", stage: "New", mergedInto: "a", createdAt: iso(1) },
  ],
  activities: [
    { leadId: "b", type: "Call", duration: 0, occurredAt: iso(0.5) },
    { leadId: "d", type: "System", text: "Lead assigned", createdAt: iso(2) },
  ],
  tasks: [{ leadId: "b", status: "Open", due: iso(-2) }, { leadId: "a", status: "Done", due: iso(5) }, { leadId: "d", status: "Open", due: iso(-48) }],
};
const ids = (r) => r.leads.map((l) => l.id);

test("an administrator's lists hold everyone's leads, with who has each, in the same views as the web", () => {
  const page = leadLists((k) => data[k], "u1", 330, now);
  const r = page("active", "active", 0);
  assert.deepEqual(ids(r), ["b", "a", "d"]);
  assert.equal(r.total, 3);
  assert.deepEqual(r.counts, { active: 3, all: 4, fresh: 2, today: 2, neverPicked: 1, interested: 1, customer: 1, due: 1, unassigned: 1, untouched: 2, mine: 1, "st:New": 2, "st:Interested Customer": 1, "st:Won": 1 });
  assert.deepEqual([r.leads[0].ownerName, r.leads[1].ownerName, r.leads[2].ownerName], ["Asha", "Bina", ""]);
  assert.deepEqual(ids(page("st:Won", "newest", 0)), ["c"]);
  assert.deepEqual(ids(page("all", "name", 0)), ["b", "d", "c", "a"]);
  assert.deepEqual(ids(page("all", "oldest", 0)), ["c", "b", "d", "a"]);
  assert.deepEqual(ids(page("due", "newest", 0)), ["b"]);
  assert.deepEqual(page("st:Lost", "newest", 0).leads, []);
});

test("long lists come in pages that neither repeat nor miss a lead; unknown views are refused", () => {
  const leads = Array.from({ length: PAGE * 2 + 7 }, (_, i) => ({ id: "l" + i, name: "Same", stage: "New", owner: "u2", createdAt: iso(10) }));
  const page = leadLists((k) => (k === "leads" ? leads : []), "u1", 330, now);
  const seen = [0, 1, 2, 3].flatMap((n) => ids(page("all", "newest", n)));
  assert.equal(seen.length, leads.length);
  assert.equal(new Set(seen).size, leads.length);
  assert.deepEqual(["active", "st:Won", "mine", "st:Nope", "toString", ""].map(knownView), [true, true, true, false, false, false]);
});
