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
        return { trades: saved.trades || [], name: saved.name || "You" };
      } catch { return { trades: [], name: "You" }; }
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
      async listProfiles() { return [{ id: "solo", display_name: read().name }]; },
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
        d.trades.push(...trades.map((t, i) => ({ ...t, user_id: "solo", created_at: new Date(now + i).toISOString() })));
        write(d);
      },
      async deleteTrade(t) { const d = read(); d.trades = d.trades.filter((x) => x.id !== t.id); write(d); },
      async deleteAllMine() { const d = read(); d.trades = []; write(d); },
      // Solo screenshots are stored inline as a (compressed) data URL.
      async uploadScreenshot(blob) {
        return await new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result);
          r.onerror = () => rej(new Error("Couldn't read the image."));
          r.readAsDataURL(blob);
        });
      },
      async removeScreenshot() {},
      async removeScreenshotIfUnused() {},
      async screenshotUrl(path) { return path; },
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
    const COLS = "id,user_id,date,symbol,side,qty,entry,exit,stop,target,fees,setup,notes,screenshot,created_at";
    const toRow = (t) => ({
      date: t.date, symbol: t.symbol, side: t.side, qty: t.qty, entry: t.entry, exit: t.exit,
      stop: t.stop, target: t.target, fees: t.fees, setup: t.setup, notes: t.notes, screenshot: t.screenshot,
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
        const { data, error } = await sb.from("profiles").select("id,display_name").order("display_name");
        fail(error);
        return data;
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
      async saveMany(trades) {
        for (let i = 0; i < trades.length; i += 500) {
          const { error } = await sb.from("trades").insert(trades.slice(i, i + 500).map((t) => ({ id: t.id, ...toRow(t) })));
          fail(error);
        }
      },
      async deleteTrade(t) {
        const { error } = await sb.from("trades").delete().eq("id", t.id).eq("user_id", user.id);
        fail(error);
        if (t.screenshot) await this.removeScreenshot(t.screenshot);
      },
      async deleteAllMine() {
        const { error } = await sb.from("trades").delete().eq("user_id", user.id);
        fail(error);
        await this.removeAllMyScreenshots();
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
