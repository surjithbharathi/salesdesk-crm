import React, { useState } from "react";
import { crmSend } from "../api.js";
import { useCrm } from "../crm.jsx";
import { useToast } from "../toast.jsx";

// Adds a lead by hand, opened from the search box when nothing matches: what was typed is filled in already (a number goes
// in Phone, anything else in Name). A number that is already a lead is refused by the server with a message saying so.
export default function AddLead({ typed = "", onDone, onClose }) {
  const crm = useCrm();
  const notify = useToast();
  const text = typed.trim();
  const isNumber = /^[+\d][\d\s()-]{5,}$/.test(text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sources = [...new Set((crm.leads || []).map((l) => l.source).filter(Boolean))].sort();
  async function save(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const lead = await crmSend("POST", "leads", {
        name: f.get("name"), phone: f.get("phone"), source: f.get("source") || "Manual", company: f.get("company") || "", city: f.get("city") || "",
        stage: "New", owner: crm.me.lead ? f.get("owner") || "" : crm.me.id,
      });
      notify("Lead added");
      await crm.reload();
      onDone(lead.id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="r-scrim" onClick={onClose} />
      <form className="r-dialog" role="dialog" aria-modal="true" aria-label="Add a new lead" onSubmit={save}>
        <h2>Add a new lead</h2>
        <label className="r-field"><span>Name</span><input name="name" required maxLength={200} defaultValue={isNumber ? "" : text} autoFocus={isNumber} /></label>
        <label className="r-field"><span>Phone</span><input name="phone" type="tel" inputMode="tel" required placeholder="98400 11111" defaultValue={isNumber ? text : ""} autoFocus={!isNumber} /></label>
        <label className="r-field"><span>Where did they come from</span>
          <input name="source" list="add-lead-sources" placeholder="IndiaMART, Website, Referral" maxLength={200} />
          <datalist id="add-lead-sources">{sources.map((s) => <option key={s} value={s} />)}</datalist>
        </label>
        <label className="r-field"><span>Company</span><input name="company" maxLength={200} /></label>
        <label className="r-field"><span>City</span><input name="city" maxLength={200} /></label>
        {crm.me.lead && (
          <label className="r-field"><span>Owner</span>
            <select name="owner" defaultValue={crm.me.id}>
              <option value="">No owner yet</option>
              {(crm.me.users || []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="r-dialog-acts"><button type="button" className="r-btn ghost" onClick={onClose}>Cancel</button><button type="submit" className="r-btn" disabled={busy}>{busy ? "Adding…" : "Add lead"}</button></div>
      </form>
    </>
  );
}
