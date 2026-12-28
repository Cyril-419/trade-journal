// Data layer. Two backends with the same async API:
//   solo  - no config: one person, trades saved in this browser (localStorage).
//   cloud - Supabase: real logins, everyone sees everyone's trades, edits only their own.
"use strict";

(function () {
  const S = window.Stats;
  const cfg = window.JOURNAL_CONFIG || {};
  const LOCAL_KEY = "tradeJournal.v2";
  const LEGACY_KEY = "tradeJournal.v1";

  // ------------------------------------------------------------------ solo
  function soloStore() {
    const me = { id: "solo", email: "" };
    const read = () => {
      try {
        const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null")
          || JSON.parse(localStorage.getItem(LEGACY_KEY) || "null") || {};
        return { trades: saved.trades || [], accounts: saved.accounts || [], payouts: saved.payouts || [], mindset: saved.mindset || {}, notes: saved.notes || [], checkins: saved.checkins || {}, reviews: saved.reviews || {}, playbook: saved.playbook || [], name: saved.name || "You", avatar: saved.avatar || null };
      } catch { return { trades: [], accounts: [], payouts: [], mindset: {}, notes: [], checkins: {}, reviews: {}, playbook: [], name: "You" }; }
    };
    const write = (data) => localStorage.setItem(LOCAL_KEY, JSON.stringify(data));

    return {
      mode: "solo",
      async init() { return me; },
      onAuth() {},
      async signIn() { return me; },
      async signOut() {},
      async updatePassword() { throw new Error("Passwords are only used in the shared journal."); },
      async ensureProfile() { return { id: "solo", display_name: read().name }; },
      async setDisplayName(name) { const d = read(); d.name = name; write(d); },
      async listProfiles() { return [{ id: "solo", display_name: read().name, avatar: read().avatar }]; },
      // Solo profile pictures are kept inline as a small data URL.
      async setAvatar(blob) {
        const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("Couldn't read the image.")); r.readAsDataURL(blob); });
        const d = read(); d.avatar = url; write(d); return url;
      },
      async removeAvatar() { const d = read(); d.avatar = null; write(d); },
      async avatarUrls(paths) { return Object.fromEntries(paths.filter(Boolean).map((p) => [p, p])); },
      async listTrades() {
        return read().trades.map((t) => S.normalizeTrade({ ...t, user_id: "solo" })).filter((t) => !S.validateTrade(t));
      },
      async saveTrade(t) {
        const d = read();
        const row = { ...t, user_id: "solo", created_at: t.created_at || new Date().toISOString() };
        const i = d.trades.findIndex((x) => x.id === t.id);
        if (i >= 0) d.trades[i] = row; else d.trades.push(row);
        write(d); // throws QuotaExceededError if screenshots fill the browser's storage
        return row;
      },
      async saveMany(trades) {
        const d = read();
        const now = Date.now();
        const seen = new Set(d.trades.map((t) => t.import_key).filter(Boolean));
        const fresh = trades.filter((t) => !t.import_key || !seen.has(t.import_key));
        d.trades.push(...fresh.map((t, i) => ({ ...t, user_id: "solo", created_at: new Date(now + i).toISOString() })));
        write(d);
        return fresh.length;
      },
      async listAccounts() { return read().accounts.map((a) => ({ ...a, user_id: "solo" })); },
      async saveAccount(a) {
        const d = read();
        const row = { ...a, id: a.id || S.newId(), user_id: "solo", created_at: a.created_at || new Date().toISOString() };
        const i = d.accounts.findIndex((x) => x.id === row.id);
        if (i >= 0) d.accounts[i] = row; else d.accounts.push(row);
        write(d);
        return row;
      },
      async deleteAccount(a) {
        const d = read();
        d.accounts = d.accounts.filter((x) => x.id !== a.id);
        d.trades.forEach((t) => { if (t.account_id === a.id) t.account_id = null; });
        d.payouts.forEach((p) => { if (p.account_id === a.id) p.account_id = null; });
        write(d);
      },
      async listPayouts() { return read().payouts.map((p) => S.normalizePayout({ ...p, user_id: "solo" })); },
      async savePayout(p) {
        const d = read();
        const row = { ...p, id: p.id || S.newId(), user_id: "solo", created_at: p.created_at || new Date().toISOString() };
        const i = d.payouts.findIndex((x) => x.id === row.id);
        if (i >= 0) d.payouts[i] = row; else d.payouts.push(row);
        write(d);
        return S.normalizePayout(row);
      },
      async deletePayout(p) { const d = read(); d.payouts = d.payouts.filter((x) => x.id !== p.id); write(d); },
      async listMindset() { return Object.entries(read().mindset).map(([trade_id, m]) => ({ trade_id, ...m })); },
      // answers: null clears them.
      async saveMindset(rows) {
        const d = read();
        for (const { trade_id, answers } of rows) if (answers) d.mindset[trade_id] = answers; else delete d.mindset[trade_id];
        write(d);
      },
      async listNotes() { return read().notes; },
      async saveNote(n) {
        const d = read(), now = new Date().toISOString();
        const row = { ...n, created_at: n.created_at || now, updated_at: now };
        d.notes = [...d.notes.filter((x) => x.id !== n.id), row];
        write(d);
        return row;
      },
      async deleteNote(id) { const d = read(); d.notes = d.notes.filter((x) => x.id !== id); write(d); },
      async listPlaybook() { return read().playbook; },
      async savePlaybook(p) {
        const d = read(), now = new Date().toISOString();
        const row = { ...p, created_at: p.created_at || now, updated_at: now };
        d.playbook = [...d.playbook.filter((x) => x.id !== p.id), row];
        write(d);
        return row;
      },
      async deletePlaybook(id) { const d = read(); d.playbook = d.playbook.filter((x) => x.id !== id); write(d); },
      async listCheckins() { return Object.values(read().checkins); },
      async saveCheckin(c) {
        const d = read();
        const row = d.checkins[c.day] = { ...c, created_at: d.checkins[c.day]?.created_at || new Date().toISOString() };
        write(d);
        return row;
      },
      async deleteCheckin(day) { const d = read(); delete d.checkins[day]; write(d); },
      async listReviews() { return Object.values(read().reviews); },
      async saveReview(r) {
        const d = read(), key = `${r.period}:${r.start}`, now = new Date().toISOString();
        const row = d.reviews[key] = { ...r, created_at: d.reviews[key]?.created_at || now, updated_at: now };
        write(d);
        return row;
      },
      async deleteReview(r) { const d = read(); delete d.reviews[`${r.period}:${r.start}`]; write(d); },
      async crewEffort() { return { checkins: [], answered: [] }; }, // only you here, and your own is already loaded
      async deleteTrade(t) { const d = read(); d.trades = d.trades.filter((x) => x.id !== t.id); delete d.mindset[t.id]; write(d); },
      async deleteAllMine() { const d = read(); d.trades = []; d.mindset = {}; d.checkins = {}; write(d); },
      // Solo screenshots are stored inline as a (compressed) data URL.
      async uploadScreenshot(blob) {
        return await new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result);
          r.onerror = () => rej(new Error("Couldn't read the image."));
          r.readAsDataURL(blob);
        });
      },
      // Solo sounds live only in this browser (sounds.js keeps them).
      async soundPaths() { return null; },
      async saveSound() { return null; },
      async removeSound() {},
      async removeScreenshot() {},
      async removeScreenshotIfUnused() {},
      async screenshotUrl(path) { return window.ShotLink.isLink(path) ? window.ShotLink.imageUrl(path) : path; },
    };
  }

  // ------------------------------------------------------------------ cloud
  function looksSecret(key) {
    if (key.startsWith("sb_secret_")) return true;
    try {
      const payload = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload.role === "service_role";
    } catch { return false; }
  }

  function cloudStore() {
    if (looksSecret(cfg.supabaseKey)) {
      throw new Error("config.js has the SECRET (service_role) key. Replace it with the anon / publishable key, and rotate the secret key in Supabase.");
    }
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
    let user = null;
    const urlCache = new Map();
    const fail = (error) => { if (error) throw new Error(error.message || String(error)); };
    const COLS = "id,user_id,date,symbol,side,qty,entry,exit,stop,target,fees,setup,notes,screenshot,account_id,entry_time,exit_time,import_key,copy_group,session,kind,opt_type,strike,expiry,created_at";
    const NCOLS = "id,kind,title,body,week,trade_ids,pinned,created_at,updated_at";
    const PCOLS = "id,user_id,account_id,date,amount,note,created_at";
    const ACOLS = "id,user_id,name,firm,kind,size,daily_loss,max_dd,dd_type,dd_locks,lock_buffer,profit_target,platform_account,active,payout_rules,created_at";
    const BCOLS = "id,name,about,video,rules,avoid,created_at,updated_at";
    const CCOLS = "day,energy,focus,patience,calm,confidence,headspace,sleep,pulls,checks,plan,created_at";
    const RCOLS = "period,start,score,worked,change,focus,created_at,updated_at";
    const toRow = (t) => ({
      date: t.date, symbol: t.symbol, side: t.side, qty: t.qty, entry: t.entry, exit: t.exit,
      stop: t.stop, target: t.target, fees: t.fees, setup: t.setup, notes: t.notes, screenshot: t.screenshot,
      account_id: t.account_id, entry_time: t.entry_time, exit_time: t.exit_time, import_key: t.import_key, copy_group: t.copy_group,
      session: t.session, kind: t.kind, opt_type: t.opt_type, strike: t.strike, expiry: t.expiry,
    });
    const toAccountRow = (a) => ({
      name: a.name, firm: a.firm, kind: a.kind, size: a.size, daily_loss: a.daily_loss, max_dd: a.max_dd, dd_type: a.dd_type,
      dd_locks: a.dd_locks, lock_buffer: a.lock_buffer || 0, profit_target: a.profit_target, platform_account: a.platform_account, active: a.active,
      payout_rules: a.payout_rules || null,
    });

    return {
      mode: "cloud",
      client: sb,
      async init() {
        const { data, error } = await sb.auth.getSession();
        fail(error);
        user = data.session?.user || null;
        return user;
      },
      onAuth(cb) {
        sb.auth.onAuthStateChange((event, session) => {
          user = session?.user || null;
          cb(event, user);
        });
      },
      async signIn(email, password) {
        const { data, error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        fail(error);
        user = data.user;
        return user;
      },
      async signOut() { await sb.auth.signOut(); user = null; urlCache.clear(); },
      async updatePassword(password) { const { error } = await sb.auth.updateUser({ password }); fail(error); },

      // Returns the profile, creating it on first login. Returns null if not on the invite list.
      async ensureProfile() {
        const { data: member, error: mErr } = await sb.rpc("is_member");
        fail(mErr);
        if (!member) return null;
        const { data, error } = await sb.from("profiles").select("id,display_name").eq("id", user.id).maybeSingle();
        fail(error);
        if (data) return data;
        const name = (user.email || "Trader").split("@")[0].slice(0, 30);
        const ins = await sb.from("profiles").insert({ id: user.id, display_name: name }).select("id,display_name").single();
        fail(ins.error);
        return ins.data;
      },
      async setDisplayName(name) {
        const { error } = await sb.from("profiles").update({ display_name: name }).eq("id", user.id);
        fail(error);
      },
      async listProfiles() {
        let { data, error } = await sb.from("profiles").select("id,display_name,avatar").order("display_name");
        // Before the profile-picture update to the database, there's no avatar column yet.
        if (error && /avatar/i.test(error.message)) ({ data, error } = await sb.from("profiles").select("id,display_name").order("display_name"));
        fail(error);
        return data;
      },
      async setAvatar(blob) {
        const path = `${user.id}/${S.newId()}.jpg`;
        const up = await sb.storage.from("avatars").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
        fail(up.error);
        const { data: old } = await sb.from("profiles").select("avatar").eq("id", user.id).maybeSingle();
        const { error } = await sb.from("profiles").update({ avatar: path }).eq("id", user.id);
        if (error) { await sb.storage.from("avatars").remove([path]); fail(error); }
        if (old?.avatar && old.avatar !== path) await sb.storage.from("avatars").remove([old.avatar]);
        return path;
      },
      async removeAvatar() {
        const { data: old } = await sb.from("profiles").select("avatar").eq("id", user.id).maybeSingle();
        const { error } = await sb.from("profiles").update({ avatar: null }).eq("id", user.id);
        fail(error);
        if (old?.avatar) await sb.storage.from("avatars").remove([old.avatar]);
      },
      // One request for everyone's pictures; links last an hour and are reused for 50 minutes.
      async avatarUrls(paths) {
        const out = {}, need = [];
        for (const p of new Set(paths.filter(Boolean))) {
          const hit = urlCache.get("av:" + p);
          if (hit && hit.until > Date.now()) out[p] = hit.url; else need.push(p);
        }
        if (need.length) {
          const { data, error } = await sb.storage.from("avatars").createSignedUrls(need, 3600);
          if (!error) for (const r of data || []) if (r.signedUrl && r.path) {
            out[r.path] = r.signedUrl;
            urlCache.set("av:" + r.path, { url: r.signedUrl, until: Date.now() + 50 * 60 * 1000 });
          }
        }
        return out;
      },
      // Which clip plays for each kind: { win: { path, shared }, ... }. Your own beats the shared one.
      async soundPaths() {
        const out = {};
        for (const [folder, shared] of [["shared", true], [user.id, false]]) {
          const { data, error } = await sb.storage.from("sounds").list(folder, { limit: 100, sortBy: { column: "created_at", order: "asc" } });
          fail(error);
          for (const f of data || []) out[f.name.match(/^[a-z]*/)[0]] = { path: `${folder}/${f.name}`, shared };
        }
        return out;
      },
      async downloadSound(path) {
        const { data, error } = await sb.storage.from("sounds").download(path);
        fail(error);
        return data;
      },
      async saveSound(kind, blob) {
        const path = `${user.id}/${kind}-${S.newId()}.wav`;
        const { error } = await sb.storage.from("sounds").upload(path, blob, { contentType: "audio/wav", upsert: false });
        fail(error);
        await this.removeSound(kind, path);
        return path;
      },
      async removeSound(kind, keep) {
        const { data, error } = await sb.storage.from("sounds").list(user.id, { limit: 100 });
        fail(error);
        const old = (data || []).map((f) => `${user.id}/${f.name}`).filter((p) => p !== keep && p.startsWith(`${user.id}/${kind}-`));
        if (old.length) fail((await sb.storage.from("sounds").remove(old)).error);
      },
      async listTrades() {
        const out = [];
        const PAGE = 1000;
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await sb.from("trades").select(COLS)
            .order("date").order("created_at").range(from, from + PAGE - 1);
          fail(error);
          out.push(...data);
          if (data.length < PAGE) break;
        }
        return out.map(S.normalizeTrade);
      },
      async saveTrade(t) {
        const exists = t.created_at; // only rows that came from the server have this
        const q = exists
          ? sb.from("trades").update(toRow(t)).eq("id", t.id).eq("user_id", user.id)
          : sb.from("trades").insert({ id: t.id, ...toRow(t) });
        const { data, error } = await q.select(COLS).single();
        fail(error);
        return S.normalizeTrade(data);
      },
      // Imported rows carry an import_key; the database skips any it already has.
      async saveMany(trades) {
        let added = 0;
        const keyed = trades.filter((t) => t.import_key), plain = trades.filter((t) => !t.import_key);
        for (let i = 0; i < keyed.length; i += 500) {
          const { data, error } = await sb.from("trades")
            .upsert(keyed.slice(i, i + 500).map((t) => ({ id: t.id, ...toRow(t) })), { onConflict: "user_id,import_key", ignoreDuplicates: true })
            .select("id");
          fail(error);
          added += data.length;
        }
        for (let i = 0; i < plain.length; i += 500) {
          const { error } = await sb.from("trades").insert(plain.slice(i, i + 500).map((t) => ({ id: t.id, ...toRow(t) })));
          fail(error);
          added += Math.min(500, plain.length - i);
        }
        return added;
      },
      async listAccounts() {
        const { data, error } = await sb.from("accounts").select(ACOLS).order("created_at");
        fail(error);
        return data;
      },
      async saveAccount(a) {
        const q = a.id
          ? sb.from("accounts").update(toAccountRow(a)).eq("id", a.id).eq("user_id", user.id)
          : sb.from("accounts").insert(toAccountRow(a));
        const { data, error } = await q.select(ACOLS).single();
        fail(error);
        return data;
      },
      async deleteAccount(a) {
        const { error } = await sb.from("accounts").delete().eq("id", a.id).eq("user_id", user.id);
        fail(error);
      },
      async listPayouts() {
        const { data, error } = await sb.from("payouts").select(PCOLS).order("date");
        fail(error);
        return data.map(S.normalizePayout);
      },
      async savePayout(p) {
        const row = { account_id: p.account_id, date: p.date, amount: p.amount, note: p.note };
        const q = p.created_at
          ? sb.from("payouts").update(row).eq("id", p.id).eq("user_id", user.id)
          : sb.from("payouts").insert({ id: p.id, ...row });
        const { data, error } = await q.select(PCOLS).single();
        fail(error);
        return S.normalizePayout(data);
      },
      async deletePayout(p) {
        const { error } = await sb.from("payouts").delete().eq("id", p.id).eq("user_id", user.id);
        fail(error);
      },
      // Mindset answers sit in their own table because the database only shows them to the person who
      // wrote them, while trades are visible to the whole crew. Deleting a trade deletes its answers.
      async listMindset() {
        const out = [], PAGE = 1000;
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await sb.from("trade_mindset").select("trade_id,plan,broke,focus,confidence")
            .eq("user_id", user.id).order("trade_id").range(from, from + PAGE - 1);
          fail(error);
          out.push(...data);
          if (data.length < PAGE) return out;
        }
      },
      // answers: null clears them.
      async saveMindset(rows) {
        const keep = rows.filter((r) => r.answers), clear = rows.filter((r) => !r.answers).map((r) => r.trade_id);
        for (let i = 0; i < keep.length; i += 500) {
          const { error } = await sb.from("trade_mindset")
            .upsert(keep.slice(i, i + 500).map(({ trade_id, answers: a }) => ({ trade_id, user_id: user.id, plan: a.plan, broke: a.broke, focus: a.focus, confidence: a.confidence })), { onConflict: "trade_id" });
          fail(error);
        }
        for (let i = 0; i < clear.length; i += 100) {
          const { error } = await sb.from("trade_mindset").delete().in("trade_id", clear.slice(i, i + 100)).eq("user_id", user.id);
          fail(error);
        }
      },
      // The notebook is private: the database only shows a note to the person who wrote it.
      async listNotes() {
        const out = [], PAGE = 1000;
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await sb.from("notes").select(NCOLS).eq("user_id", user.id).order("id").range(from, from + PAGE - 1);
          fail(error);
          out.push(...data);
          if (data.length < PAGE) return out;
        }
      },
      async saveNote(n) {
        const row = { kind: n.kind, title: n.title, body: n.body, week: n.week, trade_ids: n.trade_ids, pinned: n.pinned, updated_at: new Date().toISOString() };
        const q = n.created_at // only notes that came from the server have this
          ? sb.from("notes").update(row).eq("id", n.id).eq("user_id", user.id)
          : sb.from("notes").insert({ id: n.id, ...row });
        const { data, error } = await q.select(NCOLS).single();
        fail(error);
        return data;
      },
      async deleteNote(id) {
        const { error } = await sb.from("notes").delete().eq("id", id).eq("user_id", user.id);
        fail(error);
      },
      // The playbook is private in the same way.
      async listPlaybook() {
        const { data, error } = await sb.from("playbook").select(BCOLS).eq("user_id", user.id).order("name").limit(500);
        fail(error);
        return data;
      },
      async savePlaybook(p) {
        const row = { name: p.name, about: p.about, video: p.video, rules: p.rules, avoid: p.avoid, updated_at: new Date().toISOString() };
        const q = p.created_at // only pages that came from the server have this
          ? sb.from("playbook").update(row).eq("id", p.id).eq("user_id", user.id)
          : sb.from("playbook").insert({ id: p.id, ...row });
        const { data, error } = await q.select(BCOLS).single();
        fail(error);
        return data;
      },
      async deletePlaybook(id) {
        const { error } = await sb.from("playbook").delete().eq("id", id).eq("user_id", user.id);
        fail(error);
      },
      // Check-ins are private too: one a day, only readable by the person who wrote it.
      async listCheckins() {
        const { data, error } = await sb.from("checkins").select(CCOLS).eq("user_id", user.id).order("day", { ascending: false }).limit(1000);
        fail(error);
        return data;
      },
      async saveCheckin(c) {
        const { data, error } = await sb.from("checkins")
          .upsert({ user_id: user.id, day: c.day, energy: c.energy, focus: c.focus, patience: c.patience, calm: c.calm, confidence: c.confidence, headspace: c.headspace, sleep: c.sleep, pulls: c.pulls, checks: c.checks, plan: c.plan }, { onConflict: "user_id,day" })
          .select(CCOLS).single();
        fail(error);
        return data;
      },
      async deleteCheckin(day) {
        const { error } = await sb.from("checkins").delete().eq("user_id", user.id).eq("day", day);
        fail(error);
      },
      // Reviews are private too: one a day and one a week, only readable by the person who wrote it.
      async listReviews() {
        const { data, error } = await sb.from("reviews").select(RCOLS).eq("user_id", user.id).order("start", { ascending: false }).limit(1000);
        fail(error);
        return data;
      },
      async saveReview(r) {
        const { data, error } = await sb.from("reviews")
          .upsert({ user_id: user.id, period: r.period, start: r.start, score: r.score, worked: r.worked, change: r.change, focus: r.focus, updated_at: new Date().toISOString() }, { onConflict: "user_id,period,start" })
          .select(RCOLS).single();
        fail(error);
        return data;
      },
      async deleteReview(r) {
        const { error } = await sb.from("reviews").delete().eq("user_id", user.id).eq("period", r.period).eq("start", r.start);
        fail(error);
      },
      // What the crew's points need from the private tables: who checked in when, and which trades have
      // the plan question answered. Never what anyone answered.
      async crewEffort() {
        const { data, error } = await sb.rpc("crew_effort");
        fail(error);
        return { checkins: data?.checkins || [], answered: data?.answered || [] };
      },
      async deleteTrade(t, { keepShot = false } = {}) {
        const { error } = await sb.from("trades").delete().eq("id", t.id).eq("user_id", user.id);
        fail(error);
        if (t.screenshot && !keepShot) await this.removeScreenshot(t.screenshot);
      },
      async deleteAllMine() {
        const { error } = await sb.from("trades").delete().eq("user_id", user.id);
        fail(error);
        await this.removeAllMyScreenshots();
        const { error: cErr } = await sb.from("checkins").delete().eq("user_id", user.id);
        if (cErr && !/PGRST205|42P01/.test(cErr.code)) fail(cErr); // those mean the table isn't there yet, so nothing is left behind
      },
      // Clears every file in this user's screenshot folder, so nothing is left in storage.
      async removeAllMyScreenshots() {
        for (;;) {
          const { data, error } = await sb.storage.from("screenshots").list(user.id, { limit: 100 });
          if (error || !data?.length) return;
          const paths = data.filter((f) => f.id).map((f) => `${user.id}/${f.name}`);
          if (!paths.length) return;
          const res = await sb.storage.from("screenshots").remove(paths);
          if (res.error || data.length < 100) return;
        }
      },
      // Deletes an uploaded screenshot that no trade points to (e.g. the save after the upload failed).
      async removeScreenshotIfUnused(path) {
        if (!path || !path.startsWith(user.id + "/")) return;
        const { data, error } = await sb.from("trades").select("id").eq("screenshot", path).limit(1);
        if (!error && !data.length) await this.removeScreenshot(path);
      },
      async uploadScreenshot(blob) {
        const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
        const path = `${user.id}/${S.newId()}.${ext}`;
        const { error } = await sb.storage.from("screenshots").upload(path, blob, { contentType: blob.type, upsert: false });
        fail(error);
        return path;
      },
      async removeScreenshot(path) {
        if (path && path.startsWith(user.id + "/")) await sb.storage.from("screenshots").remove([path]);
      },
      async screenshotUrl(path) {
        if (!path) return null;
        if (window.ShotLink.isLink(path)) return window.ShotLink.imageUrl(path); // null: can only be opened
        const hit = urlCache.get(path);
        if (hit && hit.until > Date.now()) return hit.url;
        const { data, error } = await sb.storage.from("screenshots").createSignedUrl(path, 3600);
        fail(error);
        urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
        return data.signedUrl;
      },
    };
  }

  const cloudConfigured = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
  try {
    window.Store = cloudConfigured ? cloudStore() : soloStore();
  } catch (e) {
    window.Store = null;
    window.StoreError = e.message;
  }
})();
