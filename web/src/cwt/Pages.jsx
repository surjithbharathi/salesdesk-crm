import React, { useEffect, useMemo, useRef, useState } from "react";
import { crmGet } from "../api.js";
import { useCrm } from "../crm.jsx";
import { avClass, hashFor, initials } from "../format.js";
import { TIcon } from "./icons.jsx";
import AddLead from "./AddLead.jsx";
import { useOthersLeads, OthersLeads } from "./OthersLeads.jsx";
import { stageTone, statusOf } from "./PageUtil.js";
import CwtCalls from "./PageCalls.jsx";
import CwtFollowups from "./PageFollowups.jsx";
import CwtReports from "./PageReports.jsx";

// My Calls, Search, Follow Ups and Reports in the Salesdesk (telecrm skin) look. My Calls, Follow Ups and Reports live in
// PageCalls.jsx, PageFollowups.jsx and PageReports.jsx; the style sheets are cwt/r-pages.css and cwt/pages.css.
export { CwtCalls, CwtFollowups, CwtReports };
// ---------------------------------------------------------------- Search
// The search modes. "Everything" looks at name, business, phone, email, city, state and source; the others look at one thing.
const MODES = [
  ["auto", "Everything", "search"],
  ["name", "Name & business", "user"],
  ["phone", "Phone", "phone"],
  ["place", "City & state", "pin"],
  ["email", "Email", "mail"],
];
// A typed number as the digits to look for: +91 / 0 in front of a 10-digit mobile number are dropped, so "+91 98400 11111"
// finds a lead saved as 9840011111.
const phoneDigits = (s) => {
  const d = String(s || "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
};
// "+919840011111" as "+91 98400 11111"; other numbers as saved
const showPhone = (p) => String(p || "").replace(/^(?:\+?91)?(\d{5})(\d{5})$/, "+91 $1 $2");
export function CwtSearch({ params }) {
  const crm = useCrm();
  const [query, setQuery] = useState(params.q || "");
  // the top search bar's "See all" changes ?q= while this page is open: show that search, not the old box
  useEffect(() => { if (params.q != null) setQuery(params.q); }, [params.q]);
  const [mode, setMode] = useState("auto");
  const [adding, setAdding] = useState(null);
  const input = useRef(null);
  const q = query.trim().toLowerCase();
  const digits = phoneDigits(q);
  const looksLikeNumber = digits.length >= 3 && /^[+\d][\d\s()-]*$/.test(q);
  const matched = useMemo(() => {
    if (!q || !crm.state) return [];
    const byPhone = (p) => digits.length >= 3 && String(p || "").replace(/\D/g, "").includes(digits);
    const has = (...vals) => vals.some((v) => String(v || "").toLowerCase().includes(q));
    const test = {
      email: (l) => has(l.email),
      phone: (l) => byPhone(l.phone),
      name: (l) => has(l.name, l.company),
      place: (l) => has(l.city, l.state),
      auto: (l) => byPhone(l.phone) || has(l.name, l.company, l.email, l.city, l.state, l.source),
    }[mode];
    return crm.leads.filter(test).sort((a, b) => Number(!!a.archived) - Number(!!b.archived) || String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
  }, [crm.state, crm.leads, q, digits, mode]);
  const results = matched.slice(0, 100);
  // Deleted leads and blocked numbers (admins only; others get empty lists), so a search can say what happened to a lead
  // that is no longer here: deleted, or deleted and blocked. Archived leads stay in the results with an Archived tag.
  const [blockedList, setBlockedList] = useState([]);
  const [deletedList, setDeletedList] = useState([]);
  useEffect(() => {
    const load = (path, set) => crmGet(path).then((l) => set(Array.isArray(l) ? l : [])).catch(() => set([]));
    load("blocked-numbers", setBlockedList);
    load("deleted-leads", setDeletedList);
  }, []);
  const others = useOthersLeads(query);
  const sameNumber = (n) => digits.length >= 8 && (n.endsWith(digits.slice(-10)) || digits.endsWith(n));
  const blockedHit = blockedList.find((b) => sameNumber(b.phone)) || null;
  const gone = deletedList.filter((d) => sameNumber(d.phone) || (q.length >= 3 && !looksLikeNumber && d.name.toLowerCase().includes(q))).slice(0, 10);
  const dateOf = (t) => (t ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
  const byName = (id) => (id ? crm.users.get(id)?.name || "" : "");
  const pretty = (n) => `+91 ${n.replace(/(\d{5})(\d{5})$/, "$1 $2")}`;
  // a few searches to try on an empty page: the cities and sources most leads have
  const ideas = useMemo(() => {
    const top = (key) => {
      const n = new Map();
      for (const l of crm.leads || []) { const v = String(l[key] || "").trim(); if (v) n.set(v, (n.get(v) || 0) + 1); }
      return [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([v]) => v);
    };
    return [...new Set([...top("city"), ...top("source")])].slice(0, 5);
  }, [crm.leads]);
  const open = (l) => { location.hash = hashFor("/leads", { lead: l.id }); };
  const onKey = (e) => {
    if (e.key === "Enter" && results[0]) { e.preventDefault(); open(results[0]); }
    else if (e.key === "Escape") setQuery("");
  };
  const modeLabel = MODES.find(([k]) => k === mode)[1];
  const nothing = !results.length && !blockedHit && !gone.length && !others.length;
  const tooLong = looksLikeNumber && digits.length > 10;
  return (
    <div className="r-page sp-page">
      <div className="r-head">
        <div className="r-title">
          <h1>Search leads</h1>
          <p>Find any lead by name, phone, business, city or email. Deleted and blocked numbers show up here too.</p>
        </div>
        <button type="button" className="r-btn lg" onClick={() => setAdding(query.trim())}><TIcon name="plus" />Add lead</button>
      </div>

      <div className="sp-box">
        <label className="sp-field">
          <TIcon name="search" />
          <input ref={input} type="search" placeholder="Type a name, phone number, business or city" aria-label="Search leads" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} autoFocus />
          {query && <button type="button" className="sp-clear" aria-label="Clear search" onClick={() => { setQuery(""); input.current?.focus(); }}><TIcon name="x" /></button>}
        </label>
        <div className="sp-modes" role="radiogroup" aria-label="Search in">
          <span className="sp-in">Search in</span>
          {MODES.map(([k, label, icon]) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={`r-chip${mode === k ? " on" : ""}`} onClick={() => { setMode(k); input.current?.focus(); }}><TIcon name={icon} />{label}</button>
          ))}
        </div>
      </div>

      {!q ? (
        <div className="sp-empty">
          <span className="sp-empty-icon"><TIcon name="search" /></span>
          <h2>Search {crm.leads?.length ? `${crm.leads.length.toLocaleString("en-IN")} leads` : "your leads"}</h2>
          <p>Type part of a name or the last digits of a number. Press <kbd>Enter</kbd> to open the first match, <kbd>/</kbd> anywhere to jump to the search bar.</p>
          {!!ideas.length && <div className="sp-ideas"><span>Try</span>{ideas.map((v) => <button key={v} type="button" className="r-chip" onClick={() => { setMode("auto"); setQuery(v); }}>{v}</button>)}</div>}
        </div>
      ) : (
        <>
          <p className="sp-count" role="status">
            <b>{matched.length.toLocaleString("en-IN")}</b> {matched.length === 1 ? "lead matches" : "leads match"} “{query.trim()}”{mode !== "auto" && <> in {modeLabel.toLowerCase()}</>}
            {matched.length > results.length && <span> · showing the {results.length} most recent</span>}
          </p>
          {(blockedHit || gone.length > 0) && (
            <div className="sp-notes">
              {blockedHit && (
                <div className="gone-note blocked" role="status">
                  <b>{pretty(blockedHit.phone)}: {gone.some((d) => d.phone === blockedHit.phone) || blockedHit.name ? "Deleted and blocked" : "Blocked"}</b>
                  <span>{blockedHit.name ? `"${blockedHit.name}" ` : "This number "}was blocked{blockedHit.at ? ` on ${dateOf(blockedHit.at)}` : ""}{byName(blockedHit.by) ? ` by ${byName(blockedHit.by)}` : ""}. Calls and WhatsApp from it do not create a lead.</span>
                  <a href={hashFor("/settings", { tab: "blocked" })}>Manage blocked numbers</a>
                </div>
              )}
              {gone.filter((d) => !(blockedHit && d.phone === blockedHit.phone)).map((d) => (
                <div key={d.id} className="gone-note" role="status">
                  <b>{d.name || pretty(d.phone)}: {d.blocked ? "Deleted and blocked, now unblocked" : "Deleted"}</b>
                  <span>{d.phone ? `${pretty(d.phone)}. ` : ""}Deleted on {dateOf(d.at)}{byName(d.by) ? ` by ${byName(d.by)}` : ""}. {d.blocked ? "The number was unblocked later, so" : "The number is not blocked, so"} a new call or chat from it creates a new lead.</span>
                </div>
              ))}
            </div>
          )}
          <OthersLeads leads={others} />
          {results.length > 0 && (
            <div className="sp-table" role="table" aria-label="Matching leads">
              <div className="sp-row sp-headrow" role="row"><span role="columnheader">Lead</span><span role="columnheader">Phone</span><span role="columnheader">Stage</span><span role="columnheader">Owner</span><span role="columnheader">City</span></div>
              {results.map((l) => (
                <a key={l.id} className="sp-row" role="row" href={hashFor("/leads", { lead: l.id })}>
                  <span className="sp-lead" role="cell">
                    <span className={`av md ${avClass(l.name)}`}>{initials(l.name || l.phone)}</span>
                    <span className="sp-name"><b>{l.name || l.phone}</b><small>{[l.company, l.source].filter(Boolean).join(" · ") || "\u00a0"}</small></span>
                  </span>
                  <span className="sp-phone" role="cell">{l.phone ? showPhone(l.phone) : "—"}</span>
                  <span role="cell"><span className={`r-tag ${stageTone(l)}`}>{statusOf(l)}</span>{l.archived && <span className="r-tag grey sp-arch">Archived</span>}</span>
                  <span className="sp-owner" role="cell">{crm.users.get(l.owner)?.name || <i>No owner</i>}</span>
                  <span className="sp-city" role="cell">{[l.city, l.state].filter(Boolean).join(", ") || "—"}</span>
                </a>
              ))}
            </div>
          )}
          {nothing && (
            <div className="sp-empty">
              <span className="sp-empty-icon"><TIcon name="search" /></span>
              <h2>No lead matches “{query.trim()}”</h2>
              {tooLong ? <p>That number has <b>{digits.length} digits</b>. A mobile number has 10, so check it for a typo, or search the last 5 or 6 digits.</p>
                : <p>{mode !== "auto" ? `Only ${modeLabel.toLowerCase()} was searched. ` : ""}Check the spelling, try fewer letters, or search the last few digits of the number.</p>}
              <div className="sp-acts">
                {mode !== "auto" && <button type="button" className="r-btn ghost" onClick={() => setMode("auto")}>Search everything</button>}
                {tooLong && <button type="button" className="r-btn ghost" onClick={() => setQuery(digits.slice(-6))}>Search “{digits.slice(-6)}”</button>}
                <button type="button" className="r-btn" onClick={() => setAdding(query.trim())}><TIcon name="plus" />Add “{query.trim().length > 24 ? `${query.trim().slice(0, 24)}…` : query.trim()}” as a new lead</button>
              </div>
            </div>
          )}
        </>
      )}
      {adding != null && <AddLead typed={adding} onClose={() => setAdding(null)} onDone={(id) => { setAdding(null); location.hash = hashFor("/leads", { lead: id }); }} />}
    </div>
  );
}
