package ai.salesdesk.companion;

import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.util.*;
import org.json.*;

/**
 * Leads: a search box that filters as you type, the view picker (the same views as the web: All Active, New Lead, Assigned
 * Today, Never Picked, Need Discussion, Interested, Is Customer, Follow-up Due, Unassigned, every pipeline stage and a few
 * other lists, each with its count), then one white list where every lead shows its initials, company and place (or a late
 * follow-up in red), its stage and a call button. "New lead" floats at the bottom.
 * A search looks through every lead on the phone, whatever view is chosen, and then through the whole CRM: the phone keeps
 * only the person's own working leads, so a colleague's lead or one closed long ago is found on the server.
 * An administrator also picks between "All leads" (the whole team's, read from the CRM a page at a time) and "My leads".
 */
final class LeadsView {
    static String view = "active", sort = "active";
    private static int limit = 100;
    private static boolean team = true;
    private static final String[][] SORTS = {{"active", "Recently active"}, {"newest", "Newest first"}, {"oldest", "Oldest first"}, {"name", "Name A–Z"}};
    private static final int PAGE = 100;

    // the same views and rules as the web's lead views (web/src/cwt/Views.jsx)
    private static final String[][] WORK = {{"active", "All Active"}, {"fresh", "New Lead"}, {"today", "Assigned Today"}, {"neverPicked", "Never Picked"}, {"discussion", "Need Discussion"}, {"interested", "Interested"}, {"customer", "Is Customer"}, {"due", "Follow-up Due"}, {"unassigned", "Unassigned"}};
    private static final String[] PIPELINE = {"Interested Customer", "Requirement Discussion", "Quotation Shared", "Loan Document Collected", "Loan in Process", "Advance Received", "Machine Dispatched", "Machine Delivered - Need to Start", "Won", "Later Purchase", "Lost"};
    private static final String[][] OTHER = {{"all", "All Leads"}, {"mine", "My Leads"}, {"untouched", "Not called yet"}};
    private static final List<String> CUSTOMER = Arrays.asList("Advance Received", "Machine Dispatched", "Machine Delivered - Need to Start", "Won");

    private LeadsView() {}

    /** The pipeline step a lead is at, as the web shows it. */
    static String statusOf(JSONObject l) {
        String stage = l.optString("stage", "New");
        if (stage.isEmpty() || stage.equals("New")) return "New";
        String deal = l.optString("deal");
        if (Arrays.asList(PIPELINE).contains(deal)) return deal;
        if (stage.equals("Closed")) return "Won".equals(l.optString("disposition")) ? "Won" : "Lost".equals(l.optString("disposition")) ? "Lost" : "New";
        switch (stage) { case "Prospecting": return "Requirement Discussion"; case "Opportunity": return "Interested Customer"; case "Quotation given": return "Quotation Shared"; default: return "New"; }
    }

    /** What the views need about each lead: calls made and answered, assigned today, and the next follow-up. */
    private static final class Facts {
        final Map<String, int[]> calls = new HashMap<>();
        final Set<String> assignedToday = new HashSet<>();
        final Map<String, Long> nextDue = new HashMap<>();
        final String me; final long endOfDay;
        Facts(MainActivity a) {
            me = SecureConfig.prefs(a).getString("userId", "");
            java.time.ZoneId z = java.time.ZoneId.systemDefault();
            java.time.LocalDate today = java.time.LocalDate.now(z);
            endOfDay = today.plusDays(1).atStartOfDay(z).toInstant().toEpochMilli() - 1;
            JSONArray acts = a.rows("activities");
            for (int i = 0; i < acts.length(); i++) {
                JSONObject x = acts.optJSONObject(i); if (x == null) continue;
                String id = x.optString("leadId");
                if ("Call".equals(x.optString("type"))) { int[] c = calls.computeIfAbsent(id, k -> new int[2]); c[0]++; if (x.optLong("duration", 0) > 0) c[1]++; }
                else if ("System".equals(x.optString("type")) && x.optString("text").toLowerCase(Locale.ROOT).contains("assign") && sameDay(a.activityTime(x), today, z)) assignedToday.add(id);
            }
            JSONArray leads = a.rows("leads");
            for (int i = 0; i < leads.length(); i++) { JSONObject l = leads.optJSONObject(i); if (l != null && !l.optString("owner").isEmpty() && sameDay(Ui.ms(l.optString("createdAt")), today, z)) assignedToday.add(l.optString("id")); }
            for (JSONObject t : MyDayView.openTasks(a)) { long d = Ui.ms(t.optString("due")); if (d > 0) nextDue.merge(t.optString("leadId"), d, Math::min); }
        }
        private static boolean sameDay(long t, java.time.LocalDate d, java.time.ZoneId z) { return t > 0 && java.time.Instant.ofEpochMilli(t).atZone(z).toLocalDate().equals(d); }
    }

    private interface Test { boolean ok(JSONObject l); }

    private static Test testOf(String id, Facts f) {
        if (id.startsWith("st:")) { String s = id.substring(3); return l -> statusOf(l).equals(s); }
        Test active = l -> !"Closed".equals(l.optString("stage"));
        switch (id) {
            case "all": return l -> true;
            case "mine": return l -> l.optString("owner").equals(f.me);
            case "fresh": return l -> "New".equals(l.optString("stage", "New")) || l.optString("stage").isEmpty();
            case "today": return l -> active.ok(l) && f.assignedToday.contains(l.optString("id"));
            case "neverPicked": return l -> { int[] c = f.calls.get(l.optString("id")); return active.ok(l) && c != null && c[0] > 0 && c[1] == 0; };
            case "discussion": return l -> "Prospecting".equals(l.optString("stage"));
            case "interested": return l -> "Opportunity".equals(l.optString("stage"));
            case "customer": return l -> l.optBoolean("repeat") || CUSTOMER.contains(statusOf(l));
            case "due": return l -> { Long d = f.nextDue.get(l.optString("id")); return active.ok(l) && d != null && d <= f.endOfDay; };
            case "unassigned": return l -> active.ok(l) && l.optString("owner").isEmpty();
            case "untouched": return l -> active.ok(l) && l.optString("firstTouchAt").isEmpty() && !f.calls.containsKey(l.optString("id"));
            default: return active;
        }
    }

    private static String labelOf(String id) {
        if (id.startsWith("st:")) return id.substring(3);
        for (String[] v : WORK) if (v[0].equals(id)) return v[1];
        for (String[] v : OTHER) if (v[0].equals(id)) return v[1];
        return "All Active";
    }

    private static String num(int n) { return java.text.NumberFormat.getIntegerInstance(new Locale("en", "IN")).format(n); }

    /** The view picker: a sheet with the work views, then every stage, then the other lists, each with its count. */
    private static void pickView(MainActivity a, JSONArray all, Facts f, JSONObject teamCounts) {
        Sheet s = new Sheet(a, "Lead views", "Tap one to see its leads");
        List<String> ids = new ArrayList<>();
        for (String[] v : WORK) ids.add(v[0]);
        ids.add("st:New"); for (String p : PIPELINE) ids.add("st:" + p);
        for (String[] v : OTHER) ids.add(v[0]);
        Map<String, Test> tests = new LinkedHashMap<>(); for (String id : ids) tests.put(id, testOf(id, f));
        Map<String, Integer> counts = new HashMap<>();
        if (teamCounts != null) for (String id : ids) counts.put(id, teamCounts.optInt(id));
        else for (int i = 0; i < all.length(); i++) { JSONObject l = all.optJSONObject(i); if (l == null) continue; for (Map.Entry<String, Test> e : tests.entrySet()) if (e.getValue().ok(l)) counts.merge(e.getKey(), 1, Integer::sum); }
        LinearLayout g = null; String group = "";
        for (String id : ids) {
            String now = id.startsWith("st:") ? "By stage" : Arrays.stream(OTHER).anyMatch(v -> v[0].equals(id)) ? "Other lists" : "";
            if (g == null || !now.equals(group)) {
                group = now;
                if (!now.isEmpty()) s.label(now);
                g = Ui.group(a, s.body);
            } else Ui.hairline(a, g, 16);
            boolean on = id.equals(view);
            LinearLayout row = a.horizontal(); row.setPadding(a.dp(16), 0, a.dp(14), 0); row.setMinimumHeight(a.dp(48));
            if (on) row.setBackgroundColor(MainActivity.SOFT);
            TextView t = Ui.text(a, labelOf(id), 15, on, on ? MainActivity.ACCENT : MainActivity.INK); row.addView(t, new LinearLayout.LayoutParams(0, -2, 1));
            TextView c = Ui.text(a, num(counts.getOrDefault(id, 0)), 12, true, MainActivity.MUTED); c.setPadding(a.dp(8), a.dp(2), a.dp(8), a.dp(2)); c.setBackground(a.surface(on ? MainActivity.CARD : MainActivity.NEUTRAL, 10)); row.addView(c);
            row.setFocusable(true); row.setSelected(on); row.setContentDescription(labelOf(id) + ", " + counts.getOrDefault(id, 0) + " leads");
            row.setOnClickListener(v -> { view = id; limit = PAGE; s.close(); a.render(); });
            g.addView(row);
        }
        s.buttons(null, null, "Close", s::close);
        s.show();
    }

    static void draw(MainActivity a) {
        JSONArray onThisPhone = a.rows("leads");
        // "My leads" is only what the administrator owns; the phone also holds the open leads nobody owns yet
        JSONArray all = a.workspace.optBoolean("seesAllLeads") ? ownedBy(onThisPhone, SecureConfig.prefs(a).getString("userId", "")) : onThisPhone;
        Facts facts = new Facts(a);
        Test test = testOf(view, facts);
        boolean admin = a.workspace.optBoolean("seesAllLeads"), everyone = admin && team;
        Team t = everyone ? Team.of(a) : null;
        int inView = 0; for (int i = 0; i < all.length(); i++) { JSONObject l = all.optJSONObject(i); if (l != null && test.ok(l)) inView++; }

        // search, filtering as you type
        LinearLayout box = a.horizontal(); box.setPadding(a.dp(14), 0, a.dp(8), 0);
        GradientDrawable bg = a.surface(MainActivity.CARD, 24); bg.setStroke(a.dp(1), MainActivity.LINE); box.setBackground(bg);
        ImageView glass = a.glyph(R.drawable.ic_search, MainActivity.MUTED); box.addView(glass, new LinearLayout.LayoutParams(a.dp(20), a.dp(20)));
        EditText q = new EditText(a); q.setHint("Name, number, company or city"); q.setText(a.search); q.setSingleLine(); q.setTextSize(15); q.setTextColor(MainActivity.INK); q.setHintTextColor(MainActivity.MUTED);
        q.setBackground(null); q.setPadding(a.dp(10), 0, a.dp(4), 0); q.setContentDescription("Search leads"); q.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        box.addView(q, new LinearLayout.LayoutParams(0, a.dp(48), 1));
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(-1, a.dp(50)); bp.setMargins(0, a.dp(4), 0, a.dp(10)); a.content.addView(box, bp);

        // an administrator's choice: the whole team's leads or their own
        if (admin) {
            LinearLayout who = a.horizontal();
            TextView ours = Ui.pill(a, "All leads", team, MainActivity.ACCENT, () -> { if (!team) { team = true; limit = PAGE; a.render(); } });
            TextView own = Ui.pill(a, "My leads", !team, MainActivity.ACCENT, () -> { if (team) { team = false; limit = PAGE; a.render(); } });
            ours.setSelected(team); own.setSelected(!team);
            LinearLayout.LayoutParams op = new LinearLayout.LayoutParams(0, a.dp(44), 1); op.setMarginEnd(a.dp(8));
            who.addView(ours, op); who.addView(own, new LinearLayout.LayoutParams(0, a.dp(44), 1));
            LinearLayout.LayoutParams wp = new LinearLayout.LayoutParams(-1, -2); wp.setMargins(0, 0, 0, a.dp(10)); a.content.addView(who, wp);
        }

        // the view picker, like the web's: the view's name and its count, tap to change
        LinearLayout picker = a.horizontal(); picker.setPadding(a.dp(16), 0, a.dp(12), 0);
        GradientDrawable pb = a.surface(MainActivity.CARD, 14); pb.setStroke(a.dp(2), MainActivity.ACCENT); picker.setBackground(pb);
        TextView name = Ui.text(a, labelOf(view), 16, true, MainActivity.INK); name.setTypeface(android.graphics.Typeface.DEFAULT_BOLD); picker.addView(name);
        TextView n = Ui.text(a, t == null ? num(inView) : t.counts == null ? "…" : num(t.counts.optInt(view)), 12, true, MainActivity.MUTED); n.setPadding(a.dp(8), a.dp(2), a.dp(8), a.dp(2)); n.setBackground(a.surface(MainActivity.NEUTRAL, 10));
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(-2, -2); np.setMarginStart(a.dp(10)); picker.addView(n, np);
        picker.addView(new View(a), new LinearLayout.LayoutParams(0, 1, 1));
        picker.addView(Ui.text(a, "▾", 16, false, MainActivity.MUTED));
        picker.setFocusable(true); picker.setContentDescription("Lead view " + labelOf(view) + ", " + n.getText() + " leads. Change view");
        picker.setOnClickListener(v -> pickView(a, all, facts, t == null ? null : t.counts));
        a.content.addView(picker, new LinearLayout.LayoutParams(-1, a.dp(50)));

        // how many match, and the order
        LinearLayout meta = a.horizontal(); meta.setPadding(a.dp(4), a.dp(2), 0, a.dp(6));
        TextView count = Ui.text(a, "", 13, false, MainActivity.MUTED); meta.addView(count, new LinearLayout.LayoutParams(0, -2, 1));
        TextView order = Ui.text(a, "Sort: " + sortLabel() + "  ▾", 13, true, MainActivity.ACCENT); order.setPadding(a.dp(8), a.dp(10), a.dp(4), a.dp(10));
        order.setFocusable(true); order.setContentDescription("Sort leads, now " + sortLabel());
        order.setOnClickListener(v -> {
            PopupMenu m = new PopupMenu(a, order);
            for (int i = 0; i < SORTS.length; i++) m.getMenu().add(0, i, i, (SORTS[i][0].equals(sort) ? "✓  " : "     ") + SORTS[i][1]);
            m.setOnMenuItemClickListener(item -> { sort = SORTS[item.getItemId()][0]; limit = PAGE; a.render(); return true; });
            m.show();
        });
        meta.addView(order);
        a.content.addView(meta);

        LinearLayout list = a.column();
        a.content.addView(list, new LinearLayout.LayoutParams(-1, -2));
        a.content.setPadding(a.content.getPaddingLeft(), a.content.getPaddingTop(), a.content.getPaddingRight(), a.dp(96));
        LinearLayout crm = a.column();
        a.content.addView(crm, new LinearLayout.LayoutParams(-1, -2));
        Runnable fill = () -> {
            if (t != null && a.search.isEmpty()) { asked++; crm.removeAllViews(); t.show(a, list, count, n); return; }
            if (t != null) t.box = null;
            Set<String> onPhone = new HashSet<>(); count.setText(fill(a, list, a.search.isEmpty() ? all : onThisPhone, test, onPhone)); findInCrm(a, crm, onPhone);
        };
        fill.run();
        q.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int st, int c, int af) {}
            public void onTextChanged(CharSequence s, int st, int b, int c) {}
            public void afterTextChanged(Editable e) { a.search = e.toString().trim(); limit = PAGE; fill.run(); }
        });

        // the floating "New lead" button
        TextView fab = Ui.pill(a, "New lead", true, MainActivity.ACCENT, a::leadForm);
        fab.setCompoundDrawablesRelativeWithIntrinsicBounds(MyDayView.tinted(a, R.drawable.ic_plus, Color.WHITE), null, null, null); fab.setCompoundDrawablePadding(a.dp(8));
        fab.setPadding(a.dp(18), 0, a.dp(22), 0); fab.setTextSize(15); fab.setElevation(a.dp(6)); fab.setBackground(a.surface(MainActivity.ACCENT, 18));
        FrameLayout.LayoutParams fp = new FrameLayout.LayoutParams(-2, a.dp(56), Gravity.BOTTOM | Gravity.END); fp.setMargins(0, 0, a.dp(16), a.dp(16));
        a.overlay.addView(fab, fp);
    }

    private static JSONArray ownedBy(JSONArray leads, String me) {
        JSONArray own = new JSONArray();
        for (int i = 0; i < leads.length(); i++) { JSONObject l = leads.optJSONObject(i); if (l != null && me.equals(l.optString("owner"))) own.put(l); }
        return own;
    }

    private static String sortLabel() { for (String[] s : SORTS) if (s[0].equals(sort)) return s[1]; return SORTS[0][1]; }

    // when the lead was last worked on: its newest call, note or change, else when it came in
    private static Map<String, Long> lastActive(MainActivity a) {
        Map<String, Long> m = new HashMap<>();
        JSONArray acts = a.rows("activities");
        for (int i = 0; i < acts.length(); i++) { JSONObject x = acts.optJSONObject(i); if (x != null) m.merge(x.optString("leadId"), a.activityTime(x), Math::max); }
        JSONArray calls = a.rows("mobileCalls");
        for (int i = 0; i < calls.length(); i++) { JSONObject c = calls.optJSONObject(i); if (c == null) continue; long t = c.optLong("startedAt", 0); if (t == 0) t = Ui.ms(c.optString("startedAt")); m.merge(c.optString("leadId"), t, Math::max); }
        return m;
    }

    /** Fills the list and returns the count line. */
    private static String fill(MainActivity a, LinearLayout list, JSONArray all, Test test, Set<String> onPhone) {
        list.removeAllViews();
        String q = a.search.toLowerCase(Locale.ROOT), digits = a.search.replaceAll("[^0-9]", "").replaceAll("^0+", "");
        Map<String, Long> late = lateByLead(a);
        List<JSONObject> shown = new ArrayList<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject l = all.optJSONObject(i); if (l == null) continue;
            // a search is for a lead, not for a view: a Won lead is found while "All Active" is chosen
            if (q.isEmpty() && !test.ok(l)) continue;
            if (!q.isEmpty()) {
                String hay = (l.optString("name") + " " + l.optString("company") + " " + l.optString("city") + " " + l.optString("state")).toLowerCase(Locale.ROOT);
                boolean num = digits.length() >= 3 && l.optString("phone").replaceAll("[^0-9]", "").contains(digits);
                if (!hay.contains(q) && !num) continue;
            }
            shown.add(l); onPhone.add(l.optString("id"));
        }
        // late follow-ups first, then the chosen order
        Map<String, Long> active = sort.equals("active") ? a.lastActive() : Collections.emptyMap();
        shown.sort((x, y) -> {
            boolean lx = late.containsKey(x.optString("id")), ly = late.containsKey(y.optString("id"));
            if (lx != ly) return lx ? -1 : 1;
            long cx = Ui.ms(x.optString("createdAt")), cy = Ui.ms(y.optString("createdAt"));
            switch (sort) {
                case "newest": return Long.compare(cy, cx);
                case "oldest": return Long.compare(cx, cy);
                case "name": return x.optString("name").compareToIgnoreCase(y.optString("name"));
                default: return Long.compare(active.getOrDefault(y.optString("id"), cy), active.getOrDefault(x.optString("id"), cx));
            }
        });
        // nothing on the phone, but the whole CRM is being searched: its answer below says what there is
        if (shown.isEmpty() && searchesCrm(a.search)) return "";
        if (shown.isEmpty()) {
            TextView t = Ui.text(a, q.isEmpty() ? "No leads here yet." : "None of the leads on this phone match \"" + a.search + "\".", 14, false, MainActivity.MUTED);
            t.setPadding(a.dp(4), a.dp(20), a.dp(4), 0); list.addView(t); return "0 leads";
        }
        LinearLayout g = Ui.group(a, list);
        for (int i = 0; i < Math.min(limit, shown.size()); i++) {
            JSONObject l = shown.get(i);
            if (i > 0) Ui.hairline(a, g, 72);
            Long lateAt = late.get(l.optString("id"));
            String sub = lateAt != null ? "Follow-up late since " + (Ui.dayLabel(lateAt).equals("Today") ? Ui.clock(lateAt) : Ui.dayLabel(lateAt).toLowerCase(Locale.ROOT))
                : a.joined(l.optString("company"), a.joined(l.optString("city"), a.isToday(l.optString("createdAt")) ? a.joined(l.optString("source"), Ui.ago(Ui.ms(l.optString("createdAt")))) : ""));
            if (sub.isEmpty()) sub = MainActivity.prettyNumber(l.optString("phone"));
            LinearLayout row = Ui.row(a, g, Ui.avatar(a, l.optString("name"), true, 44), l.optString("name"), sub, MainActivity.INK, lateAt != null ? MainActivity.RED : MainActivity.MUTED);
            LinearLayout middle = (LinearLayout) row.getChildAt(1);
            String status = statusOf(l); int[] sc = Ui.stageColours(status);
            TextView chip = Ui.chip(a, status, sc[0], sc[1]); LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(-2, -2); cp.setMargins(0, a.dp(5), 0, 0); middle.addView(chip, cp);
            row.addView(Ui.callButton(a, l.optString("phone"), l.optString("name")));
            row.setFocusable(true); row.setContentDescription("Open lead " + l.optString("name"));
            row.setOnClickListener(v -> LeadScreen.open(a, l.optString("id"), l));
        }
        int left = shown.size() - limit;
        if (left > 0) {
            TextView more = Ui.pill(a, "Show " + Math.min(PAGE, left) + " more  ·  " + left + " left", false, MainActivity.ACCENT, () -> { limit += PAGE; a.render(); });
            LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(-1, a.dp(48)); mp.setMargins(0, a.dp(4), 0, 0); list.addView(more, mp);
        }
        return shown.size() + (shown.size() == 1 ? " lead" : " leads") + (q.isEmpty() ? "" : " in all views") + (left > 0 ? " · showing " + limit : "");
    }

    // ---- the whole team's leads, for an administrator ----

    /** One view in one order, as far as it has been read. Kept while the person looks at other screens, until a refresh or five minutes. */
    private static final class Team {
        private static Team last;
        final String key, view, sort; final List<JSONObject> rows = new ArrayList<>();
        JSONObject counts; int total, next; boolean loading; String problem = ""; long readAt;
        LinearLayout box; TextView line, badge;
        private Team(String key) { this.key = key; view = LeadsView.view; sort = LeadsView.sort; }

        static Team of(MainActivity a) {
            String key = SecureConfig.prefs(a).getString("userId", "") + "|" + System.identityHashCode(a.workspace) + "|" + LeadsView.view + "|" + LeadsView.sort; // a refresh reads it again
            boolean fresh = last != null && last.key.equals(key) && last.problem.isEmpty() && (last.loading || System.currentTimeMillis() - last.readAt < 300000);
            if (!fresh) { Team before = last; last = new Team(key); if (before != null && before.key.startsWith(SecureConfig.prefs(a).getString("userId", "") + "|")) last.counts = before.counts; }
            return last;
        }

        void show(MainActivity a, LinearLayout list, TextView count, TextView n) { box = list; line = count; badge = n; if (next == 0 && !loading && problem.isEmpty()) load(a); else paint(a); }

        private void load(MainActivity a) {
            loading = true; problem = ""; paint(a);
            final int page = next;
            new Thread(() -> {
                JSONObject r = null; String why = "";
                int tz = java.time.ZoneId.systemDefault().getRules().getOffset(java.time.Instant.now()).getTotalSeconds() / 60;
                try { r = SyncEngine.requestApi(a, "/v1/all-leads/" + tz + "/" + android.net.Uri.encode(view) + "/" + sort + "/" + page, "GET", null); }
                catch (Exception e) { why = e instanceof SyncEngine.HttpError && ((SyncEngine.HttpError) e).code == 403 ? "Only an administrator sees everyone's leads." : "Could not read the team's leads. Check the internet and try again."; }
                final JSONObject got = r; final String bad = why;
                a.runOnUiThread(() -> {
                    loading = false; problem = bad;
                    if (got != null) {
                        counts = got.optJSONObject("counts"); total = got.optInt("total"); next = page + 1; if (page == 0) readAt = System.currentTimeMillis();
                        Set<String> have = new HashSet<>(); for (JSONObject l : rows) have.add(l.optString("id"));
                        JSONArray more = got.optJSONArray("leads");
                        for (int i = 0; more != null && i < more.length(); i++) { JSONObject l = more.optJSONObject(i); if (l != null && have.add(l.optString("id"))) rows.add(l); }
                        pageSize = Math.max(1, got.optInt("pageSize", 50));
                    }
                    if (last == this) paint(a);
                });
            }).start();
        }
        private int pageSize = 50;

        private void paint(MainActivity a) {
            if (box == null) return;
            box.removeAllViews();
            if (counts != null) badge.setText(num(counts.optInt(view)));
            line.setText(next == 0 ? "" : num(total) + (total == 1 ? " lead" : " leads") + (rows.size() < total ? " · showing " + num(rows.size()) : ""));
            if (next > 0 && rows.isEmpty()) crmNote(a, box, "No leads here yet.");
            LinearLayout g = rows.isEmpty() ? null : Ui.group(a, box);
            long now = System.currentTimeMillis();
            for (int i = 0; i < rows.size(); i++) {
                JSONObject l = rows.get(i);
                if (i > 0) Ui.hairline(a, g, 72);
                String number = MainActivity.prettyNumber(l.optString("phone")), name = l.optString("name").isEmpty() ? number : l.optString("name");
                long due = l.optLong("due", 0); boolean late = due > 0 && due < now;
                String who = l.optString("ownerName").isEmpty() ? "No owner" : l.optString("ownerName");
                String sub = a.joined(who, late ? "Follow-up late since " + (Ui.dayLabel(due).equals("Today") ? Ui.clock(due) : Ui.dayLabel(due).toLowerCase(Locale.ROOT)) : a.joined(l.optString("company"), l.optString("city")));
                LinearLayout row = Ui.row(a, g, Ui.avatar(a, name, true, 44), name, sub, MainActivity.INK, late ? MainActivity.RED : MainActivity.MUTED);
                String status = l.optString("status", "New"); int[] sc = Ui.stageColours(status);
                TextView chip = Ui.chip(a, status, sc[0], sc[1]); LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(-2, -2); cp.setMargins(0, a.dp(5), 0, 0);
                ((LinearLayout) row.getChildAt(1)).addView(chip, cp);
                row.addView(Ui.callButton(a, l.optString("phone"), name));
                row.setFocusable(true); row.setContentDescription("Open lead " + name + ", " + sub + ", " + status);
                row.setOnClickListener(v -> LeadScreen.open(a, l.optString("id"), l));
            }
            if (loading) crmNote(a, box, "Reading the team's leads…");
            else if (!problem.isEmpty()) { crmNote(a, box, problem); more(a, "Try again"); }
            else if (next * pageSize < total) more(a, "Show more  ·  " + num(total - rows.size()) + " left");
        }

        private void more(MainActivity a, String label) {
            TextView t = Ui.pill(a, label, false, MainActivity.ACCENT, () -> { if (!loading) load(a); });
            LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(-1, a.dp(48)); mp.setMargins(0, a.dp(8), 0, 0); box.addView(t, mp);
        }
    }

    // ---- the rest of the CRM ----

    private static final android.os.Handler MAIN = new android.os.Handler(android.os.Looper.getMainLooper());
    private static int asked;
    private static String foundFor = "";
    private static JSONArray found = new JSONArray();
    private static long foundAt;

    /** Asks the CRM for leads that match and are not on this phone; waits until the typing pauses, and drops late answers. */
    private static void findInCrm(MainActivity a, LinearLayout box, Set<String> onPhone) {
        final int ask = ++asked;
        box.removeAllViews();
        final String words = a.search;
        if (!searchesCrm(words)) return;
        final String key = SecureConfig.prefs(a).getString("userId", "") + "|" + words;
        if (key.equals(foundFor) && System.currentTimeMillis() - foundAt < 60000) { drawFound(a, box, found, onPhone); return; }
        crmNote(a, box, "Searching the whole CRM…");
        MAIN.postDelayed(() -> {
            if (ask != asked) return;
            new Thread(() -> {
                JSONArray r = null; String problem = "";
                try { r = SyncEngine.requestApi(a, "/v1/find/" + android.net.Uri.encode(words), "GET", null).getJSONArray("leads"); }
                catch (Exception e) { problem = e instanceof SyncEngine.HttpError && ((SyncEngine.HttpError) e).code == 404 ? "This CRM cannot search other people's leads from the phone yet." : "Could not search the rest of the CRM. Check the internet and try again."; }
                final JSONArray got = r; final String why = problem;
                a.runOnUiThread(() -> {
                    if (ask != asked) return;
                    box.removeAllViews();
                    if (got == null) { crmNote(a, box, why); return; }
                    foundFor = key; found = got; foundAt = System.currentTimeMillis();
                    drawFound(a, box, got, onPhone);
                });
            }).start();
        }, 400);
    }

    /** Long enough to ask the CRM: 6 digits of a number, 3 letters of a name. */
    private static boolean searchesCrm(String words) {
        String digits = words.replaceAll("[^0-9]", "").replaceAll("^0+", "");
        return words.length() <= 80 && (words.matches("[0-9\\s+().-]+") ? digits.length() >= 6 : words.length() >= 3);
    }

    private static void crmNote(MainActivity a, LinearLayout box, String s) {
        TextView t = Ui.text(a, s, 14, false, MainActivity.MUTED); t.setPadding(a.dp(4), a.dp(12), a.dp(4), 0); box.addView(t);
    }

    /** The CRM's matches: who has each lead and its stage. One the person may not open only says whose it is. */
    private static void drawFound(MainActivity a, LinearLayout box, JSONArray leads, Set<String> onPhone) {
        LinearLayout g = null;
        for (int i = 0; i < leads.length(); i++) {
            JSONObject l = leads.optJSONObject(i); if (l == null || onPhone.contains(l.optString("id"))) continue;
            if (g == null) { Ui.heading(a, box, "Elsewhere in the CRM", "", MainActivity.MUTED); g = Ui.group(a, box); } else Ui.hairline(a, g, 72);
            boolean open = l.optBoolean("canOpen");
            String number = MainActivity.prettyNumber(l.optString("phone")), name = l.optString("name").isEmpty() ? number : l.optString("name");
            String who = l.optBoolean("mine") ? "Your lead" : l.optString("owner").isEmpty() ? "No owner" : "With " + l.optString("owner");
            String sub = a.joined(who, a.joined(l.optString("city"), l.optBoolean("archived") ? "Archived" : open ? "" : "View only"));
            LinearLayout row = Ui.row(a, g, Ui.avatar(a, name, true, 44), name, name.equals(number) ? sub : number + "\n" + sub, MainActivity.INK, MainActivity.MUTED);
            String status = l.optString("stage", "New"); int[] sc = Ui.stageColours(status);
            TextView chip = Ui.chip(a, status, sc[0], sc[1]); LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(-2, -2); cp.setMargins(0, a.dp(5), 0, 0);
            ((LinearLayout) row.getChildAt(1)).addView(chip, cp);
            row.setFocusable(true);
            if (open) {
                row.addView(Ui.callButton(a, l.optString("phone"), name));
                row.setContentDescription("Open lead " + name + ", " + sub + ", " + status);
                row.setOnClickListener(v -> LeadScreen.open(a, l.optString("id"), l));
            } else row.setContentDescription(name + ", " + sub + ", " + status);
        }
        if (g == null) crmNote(a, box, onPhone.isEmpty() ? "No lead in the CRM matches \"" + a.search + "\"." : "No other lead in the CRM matches.");
    }

    // each lead's oldest late follow-up
    private static Map<String, Long> lateByLead(MainActivity a) {
        Map<String, Long> m = new HashMap<>();
        long now = System.currentTimeMillis();
        for (JSONObject t : MyDayView.openTasks(a)) { long d = Ui.ms(t.optString("due")); if (d > 0 && d < now) m.merge(t.optString("leadId"), d, Math::min); }
        return m;
    }
}
