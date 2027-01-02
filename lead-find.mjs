// The phone app's search over the whole CRM. The phone itself keeps only the person's own working leads, so a number that
// belongs to a colleague, or a lead closed long ago, was "not found" there. Everyone learns whose lead it is and at what
// stage (as the web search tells them, see othersLeads in user-scope.mjs); company and city only come with a lead the
// person may open. `canOpen` follows the rule of the lead screen (lead-screen.mjs).
// A number needs 6 digits or more, a name 3 letters or more; at most 20, the ones the person may open first.
export function findLeads(all, query, viewer) {
  const q = String(query || "").trim().toLowerCase().slice(0, 80);
  let digits = q.replace(/\D/g, "");
  const byPhone = digits.length >= 6 && /^[\d\s+().-]+$/.test(q);
  if (!byPhone && q.length < 3) return [];
  // 0 or 00 in front of a number is a dialling prefix, not part of it
  digits = digits.replace(/^0+/, "");
  if (byPhone && digits.length < 6) return [];
  const leads = all("leads"), byId = new Map(leads.map((l) => [l.id, l]));
  const names = new Map(all("users").map((u) => [u.id, u.name || ""]));
  const out = new Map();
  for (const l of leads) {
    // a merged lead's number still leads to the lead it went into
    const lead = l.mergedInto ? byId.get(l.mergedInto) : l;
    if (!lead || lead.mergedInto || out.has(lead.id)) continue;
    const mayOpen = viewer.admin || !lead.owner || lead.owner === viewer.id;
    const hit = byPhone
      ? String(l.phone || "").replace(/\D/g, "").includes(digits)
      : (mayOpen ? [l.name, l.company, l.city] : [l.name]).some((v) => String(v || "").toLowerCase().includes(q));
    if (!hit) continue;
    out.set(lead.id, {
      id: lead.id, name: lead.name || "", phone: lead.phone || "", stage: lead.deal || (lead.stage === "Closed" && lead.disposition) || lead.stage || "New",
      owner: lead.owner ? names.get(lead.owner) || "Someone else" : "", mine: lead.owner === viewer.id, archived: Boolean(lead.archived),
      canOpen: Boolean(mayOpen && !lead.archived), ...(mayOpen ? { company: lead.company || "", city: lead.city || "" } : {}), at: String(lead.updatedAt || ""),
    });
  }
  return [...out.values()].sort((a, b) => (b.canOpen - a.canOpen) || b.at.localeCompare(a.at)).slice(0, 20).map(({ at, ...rest }) => rest);
}
