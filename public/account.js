/* StudyGuide accounts: optional sign-in (email/password or Google) with Supabase,
   and syncing of study progress across devices. Guests keep working exactly as before.
   The server only injects this file when SUPABASE_URL and SUPABASE_ANON_KEY are set. */
(function () {
  "use strict";
  var cfg = window.SG_AUTH;
  if (!cfg || !cfg.url || !cfg.anonKey) return;

  var VENDOR = "/vendor/supabase-js-2.121.0.js";
  var SYNC_META = "study-guide-sync";
  var SYNCED = ["study-guide-state", "study-guide-courses", "study-guide-exam-prefs", "study-guide-subject"];
  var sb = null, session = null, ready = false, syncing = false, pushTimer = null, applying = false, statusText = "";
  var origSetItem = Storage.prototype.setItem;
  var reloading = false;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function read(key) { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; } }
  function hasStoredSession() { try { return Object.keys(localStorage).some(function (k) { return /^sb-.+-auth-token$/.test(k); }); } catch (e) { return false; } }

  // ---------- local data <-> one JSON blob ----------
  function collect() {
    var state = read("study-guide-state");
    if (state) state.busy = false;
    var courses = read("study-guide-courses");
    return {
      state: state,
      courses: Array.isArray(courses) ? courses.map(function (c) { return Object.assign({}, c, { busy: false }); }) : [],
      examPrefs: read("study-guide-exam-prefs"),
      subject: localStorage.getItem("study-guide-subject")
    };
  }
  function hasData(d) { return Boolean((d.state && d.state.topic) || (d.courses && d.courses.length)); }
  function hash(obj) {
    var s = JSON.stringify(obj), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return String(h);
  }
  function setLocal(d) {
    applying = true;
    try {
      if (d.state) origSetItem.call(localStorage, "study-guide-state", JSON.stringify(d.state));
      origSetItem.call(localStorage, "study-guide-courses", JSON.stringify(d.courses || []));
      if (d.examPrefs) origSetItem.call(localStorage, "study-guide-exam-prefs", JSON.stringify(d.examPrefs));
      if (d.subject) origSetItem.call(localStorage, "study-guide-subject", d.subject);
    } finally { applying = false; }
  }
  function getMeta() { return read(SYNC_META) || null; }
  function setMeta(m) { origSetItem.call(localStorage, SYNC_META, JSON.stringify(m)); }

  function merge(local, remote) {
    var byId = {};
    (remote.courses || []).concat(local.courses || []).forEach(function (c) {
      var id = c.courseId || JSON.stringify([c.topic, c.subject, c.level]);
      var have = byId[id];
      if (!have || Date.parse(c.updatedAt || 0) >= Date.parse(have.updatedAt || 0)) byId[id] = c;
    });
    var courses = Object.keys(byId).map(function (k) { return byId[k]; })
      .sort(function (a, b) { return Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0); });
    var newest = courses[0];
    var state = newest ? Object.assign({}, newest, { busy: false }) : (remote.state || local.state);
    return { state: state, courses: courses, examPrefs: local.examPrefs || remote.examPrefs, subject: local.subject || remote.subject };
  }

  // ---------- sync ----------
  function setStatus(text) { statusText = text; var s = $("#account-sync"); if (s) s.textContent = text; }

  async function push() {
    if (!sb || !session || reloading) return;
    var data = collect();
    if (!hasData(data)) return;
    setStatus("Saving...");
    var res = await sb.from("user_data").upsert({ user_id: session.user.id, data: data }).select("updated_at").single();
    if (res.error) { console.error("StudyGuide save failed:", res.error); setStatus("Could not save" + (res.error.code ? " (" + res.error.code + ")" : "") + ". Will retry."); return; }
    setMeta({ hash: hash(data), at: res.data.updated_at });
    setStatus("Progress saved");
  }
  function schedulePush() {
    if (!ready || !session || applying) return;
    clearTimeout(pushTimer); setStatus("Saving...");
    pushTimer = setTimeout(function () { push().catch(function (e) { console.error("StudyGuide save failed:", e); setStatus("Offline. Will retry."); }); }, 1500);
  }
  async function pull() {
    if (!sb || !session || syncing) return;
    syncing = true;
    try {
      setStatus("Syncing...");
      var res = await sb.from("user_data").select("data, updated_at").eq("user_id", session.user.id).maybeSingle();
      if (res.error) { console.error("StudyGuide sync failed:", res.error); setStatus("Could not sync" + (res.error.code ? " (" + res.error.code + ")" : "")); return; }
      var local = collect(), meta = getMeta(), remote = res.data;
      var localChanged = hasData(local) && (!meta || meta.hash !== hash(local));
      if (!remote) { if (hasData(local)) await push(); else setStatus("Progress saved"); return; }
      var remoteChanged = !meta || meta.at !== remote.updated_at;
      if (!localChanged && !remoteChanged) { setStatus("Progress saved"); return; }
      if (localChanged && !remoteChanged) { await push(); return; }
      var next = localChanged ? merge(local, remote.data || {}) : (remote.data || {});
      setLocal(next);
      setMeta({ hash: hash(collect()), at: remote.updated_at });
      if (localChanged) { var back = await sb.from("user_data").upsert({ user_id: session.user.id, data: collect() }).select("updated_at").single(); if (!back.error) setMeta({ hash: hash(collect()), at: back.data.updated_at }); }
      try { sessionStorage.setItem("sg-synced-toast", "1"); } catch (e) {}
      reloading = true;
      location.reload();
    } finally { syncing = false; ready = true; }
  }

  // Watch writes to the synced keys so changes are pushed shortly after.
  Storage.prototype.setItem = function (key, value) {
    origSetItem.call(this, key, value);
    if (this === localStorage && SYNCED.indexOf(key) !== -1) schedulePush();
  };
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden" && session && ready) { clearTimeout(pushTimer); push().catch(function () {}); }
  });

  // ---------- "online now" ping for the admin panel ----------
  function ping() {
    if (!sb || !session) return;
    sb.rpc("ping_presence").then(function (r) { if (r.error) console.warn("Presence ping failed:", r.error.message); });
  }
  setInterval(ping, 120000);
  document.addEventListener("visibilitychange", ping);

  // ---------- full name + activity log for the admin panel ----------
  var askedName = false;
  var visitLogged = false;
  function onSignedIn() {
    if (!session) return;
    if (!visitLogged) {
      visitLogged = true;
      var names = { dashboard: "Dashboard", roadmap: "My Lessons", tutor: "AI Tutor", review: "Review Work", videos: "Video Lessons", exam: "Exam Practice", help: "Help" };
      var here = names[location.pathname.slice(1)];
      if (here) logActivity("Opened page", here);
    }
    try {
      var key = "sg-opened-" + session.user.id;
      if (!sessionStorage.getItem(key)) { sessionStorage.setItem(key, "1"); logActivity("Opened StudyGuide"); }
    } catch (e) {}
    var meta = session.user.user_metadata || {};
    if (meta.full_name || meta.name || askedName) return;
    askedName = true;
    var name = (window.prompt("Enter your full name. The StudyGuide admin can see your name and activity.") || "").trim();
    if (name) sb.auth.updateUser({ data: { full_name: name.slice(0, 80) } });
  }
  function logActivity(action, detail) {
    if (!sb || !session) return;
    sb.rpc("log_activity", { p_action: action, p_detail: detail || "" }).then(function (r) { if (r.error) console.warn("Activity not saved:", r.error.message); });
  }
  function track(input, init, response) {
    var url = new URL(String((input && input.url) || input), location.href);
    if (url.origin !== location.origin) return;
    var body = {};
    try { body = JSON.parse((init && init.body) || "{}"); } catch (e) {}
    var about = function (o) { return [o.subject, o.topic || o.step].filter(Boolean).join(": "); };
    var path = url.pathname, query = Object.fromEntries(url.searchParams);
    if (path === "/chat") response.clone().json().then(function (d) {
      if (body.mode === "review_attempt") {
        logActivity(d.passed === true ? "Passed review" : d.passed === false ? "Failed review" : "Submitted work for review",
          about(body) + "\nTutor feedback: " + (d.feedback || d.reply || ""));
      } else {
        logActivity(body.mode === "roadmap" ? "Created a lesson plan" : "Asked the AI tutor", about(body) + "\nTutor reply: " + (d.reply || ""));
      }
    }).catch(function () {});
    else if (path === "/drill") { lastDrill = about(body); logActivity("Started a practice drill", lastDrill); }
    else if (path === "/exam-questions") logActivity("Started exam practice", [body.exam, about(body)].filter(Boolean).join(" "));
    else if (path === "/exam-mark") response.clone().json().then(function (d) {
      var missed = (d.results || []).map(function (r, i) {
        var q = (body.answers || [])[i] || {};
        return r.correct ? "" : "\nQ" + (i + 1) + ": " + q.question + "\n  Chose: " + q.chosen + "\n  Correct: " + r.correctAnswer + "\n  Why: " + r.explanation;
      }).join("");
      logActivity("Finished exam practice", [body.exam, body.subject, d.score + "/" + d.total].filter(Boolean).join(" ") + "\nTutor feedback: " + (d.feedback || "") + missed);
    }).catch(function () {});
    else if (path === "/resources") logActivity("Viewed study resources", about(query));
    else if (path === "/video-search") logActivity("Searched video lessons", about(query));
    else if (path === "/transcribe") logActivity("Used voice input");
  }
  var realFetch = window.fetch;
  window.fetch = function (input, init) {
    var self = this;
    if (typeof input !== "string" || !/^\/(chat|drill|exam-questions|exam-mark|transcribe|resources|video-search)(\?|$)/.test(input)) {
      return realFetch.call(self, input, init);
    }
    // wait for sign-in to load (and renew an expired one) before asking the AI
    var request = freshSession().then(function (current) {
      var options = Object.assign({}, init);
      if (current) {
        var headers = new Headers(options.headers || {});
        headers.set("Authorization", "Bearer " + current.access_token);
        options.headers = headers;
      }
      return realFetch.call(self, input, options);
    });
    request.then(function (response) { if (session && response.ok) track(input, init, response); }).catch(function () {});
    return request;
  };
  async function freshSession() {
    if (!sb && !hasStoredSession()) return session;
    for (var i = 0; i < 100 && !sb; i++) await new Promise(function (done) { setTimeout(done, 100); });
    if (!sb) return session;
    try { var got = await sb.auth.getSession(); return (got.data && got.data.session) || session; }
    catch (e) { return session; }
  }

  // ---------- requests sent before this file loaded ----------
  window.sgToken = function () { return freshSession().then(function (s) { return s && s.access_token; }); };
  (window.sgEarly || []).splice(0).forEach(function (early) {
    early.copy.then(function (response) {
      return freshSession().then(function () { if (session && response && response.ok) track(early.input, early.init, response); });
    }).catch(function () {});
  });

  // ---------- drill pass or fail ----------
  var lastDrill = "";
  (function watchDrill() {
    var box = document.getElementById("drill-result");
    if (!box) return;
    new MutationObserver(function () {
      var text = box.textContent || "";
      var passed = text.match(/passed with (\d+\/\d+)/i), failed = text.match(/You got (\d+\/\d+)/i);
      if (passed) logActivity("Passed drill", lastDrill + "\nScore: " + passed[1]);
      else if (failed) logActivity("Failed drill", lastDrill + "\nScore: " + failed[1]);
    }).observe(box, { childList: true, characterData: true, subtree: true });
  })();

  // ---------- visitors need approval ----------
  var CONTACT = 'chekusjoseph@yahoo.com';
  var lock = null;
  async function checkAccess() {
    if (!sb || !session) return;
    var r = await sb.rpc("has_access");
    if (r.error) { console.warn("Access check failed:", r.error.message); return; }
    if (r.data === true) { notifyAssignments(); if (lock) { lock.remove(); lock = null; } return; }
    var saved = (session.user.user_metadata || {}).school_code;
    if (saved) { var joined = await sb.rpc("join_school", { p_code: saved }); if (!joined.error) { location.reload(); return; } }
    if (lock) return;
    closeModal();
    lock = el("div");
    lock.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#0b0b0d;color:#eee;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center";
    var button = function (text, onClick) {
      var b = el("button", "", text); b.type = "button";
      b.style.cssText = "width:100%;max-width:280px;padding:12px;border:0;border-radius:10px;background:#d4d820;color:#111;font-weight:700;cursor:pointer";
      b.addEventListener("click", onClick); return b;
    };
    var code = el("input"); code.placeholder = "School code";
    code.style.cssText = "width:100%;max-width:280px;padding:12px;border-radius:10px;border:1px solid #444;background:#19191d;color:#eee;text-align:center";
    var msg = el("p", "", "");
    lock.append(
      el("h2", "", "Access needed"),
      el("p", "", "To use StudyGuide, contact us: " + CONTACT + ". School accounts: your school's subscription may have ended."),
      el("p", "", "Send this email address: " + session.user.email),
      el("p", "", "School student? Enter your school code."),
      code,
      button("Join my school", async function () {
        if (!code.value.trim()) return;
        var j = await sb.rpc("join_school", { p_code: code.value.trim() });
        if (j.error) { msg.textContent = j.error.message; return; }
        location.reload();
      }),
      button("I have been approved", function () { location.reload(); }),
      button("Sign out", signOut),
      msg
    );
    document.body.append(lock);
    // Open the app by itself once the person is approved.
    var recheck = async function () {
      if (!lock || document.hidden) return;
      var again = await sb.rpc("has_access");
      if (again.data === true) location.reload();
    };
    setInterval(recheck, 10000);
    document.addEventListener("visibilitychange", recheck);
  }

  // ---------- assignments from the school ----------
  async function showAssignments() {
    var r = await sb.rpc("my_assignments");
    if (r.error) { window.alert(r.error.message); return; }
    var back = el("div");
    back.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:12px";
    var card = el("div");
    card.style.cssText = "background:#19191d;color:#eee;border-radius:14px;padding:18px;width:100%;max-width:520px;max-height:88vh;overflow:auto;text-align:left";
    var close = el("button", "btn btn-primary", "Close"); close.type = "button";
    close.addEventListener("click", function () { back.remove(); if (typeof notifyAssignments === "function") notifyAssignments(); });
    card.append(el("h3", "", "My classwork and assignments")); card.lastChild.style.setProperty("color", "#ffffff", "important");
    r.data.forEach(function (x) {
      var item = el("div"); item.style.cssText = "border-top:1px solid #333;padding:14px 0";
      var written = Boolean(x.instructions);
      var state = written ? (x.mark ? "Marked: " + x.mark : x.answer ? "Handed in" : "Not handed in")
        : !x.total ? "Not started" : x.done >= x.total ? "Finished" : x.done + " of " + x.total + " steps";
      item.append(el("strong", "", x.kind + " | " + (x.subject ? x.subject + ": " : "") + x.topic),
        el("div", "", [state, x.due ? "Due " + x.due : "", x.teacher].filter(Boolean).join(" | ")));
      if (!written) {
        item.append(el("p", "", "Create a lesson in My Lessons and type the topic exactly as shown."));
      } else {
        var text = el("p", "", x.instructions); text.style.whiteSpace = "pre-wrap";
        var box = el("textarea"); box.rows = 5; box.maxLength = 4000; box.value = x.answer || ""; box.placeholder = "Type your answer";
        box.style.cssText = "width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #444;background:#0f0f12;color:#eee;font:inherit";
        box.readOnly = Boolean(x.mark);
        item.append(text, box);
        if (x.comment) item.append(el("p", "", "Teacher: " + x.comment));
        if (!x.mark) {
          var msg = el("span", "", "");
          var send = el("button", "btn btn-primary", x.answer ? "Send again" : "Hand in"); send.type = "button";
          send.addEventListener("click", async function () {
            send.disabled = true; msg.textContent = " Sending...";
            var done = await sb.rpc("submit_work", { p_id: x.id, p_answer: box.value });
            send.disabled = false; msg.textContent = done.error ? " " + done.error.message : " Handed in.";
          });
          item.append(send, msg);
        }
      }
      card.append(item);
    });
    if (!r.data.length) card.append(el("p", "", "Nothing to do yet."));
    card.append(close); back.append(card); document.body.append(back);
  }

  // ---------- notice for unfinished assignments ----------
  var notice = null;
  async function notifyAssignments() {
    var r = await sb.rpc("my_assignments");
    if (r.error) { console.warn("Assignments:", r.error.message); return; }
    var open = (r.data || []).filter(function (x) { return !x.total || x.done < x.total; }).length;
    if (notice) { notice.remove(); notice = null; }
    if (!open) return;
    var key = r.data.map(function (x) { return x.id; }).join(",");
    try { if (sessionStorage.getItem("sg-notice-off") === key) return; } catch (e) { /* storage blocked */ }
    notice = el("button", "", "You have " + open + (open === 1 ? " assignment" : " assignments") + " to do. Tap to view.");
    notice.type = "button";
    notice.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;width:max-content;max-width:92vw;padding:14px 20px;border:0;border-radius:12px;background:#d4d820;color:#111;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.45);cursor:pointer";
    var cross = el("span", "", "\u00d7"); cross.setAttribute("aria-label", "Close"); cross.style.cssText = "display:inline-block;margin-left:12px;font-size:22px;line-height:1;vertical-align:middle";
    notice.append(cross);
    notice.addEventListener("click", function (e) {
      try { sessionStorage.setItem("sg-notice-off", key); } catch (err) { /* storage blocked */ }
      notice.remove(); notice = null;
      if (e.target !== cross) showAssignments();
    });
    document.body.append(notice);
  }

  // ---------- sign-in message design ----------
  function sgStyles() {
    if (document.getElementById("sg-message-style")) return;
    var style = el("style"); style.id = "sg-message-style";
    style.textContent =
      ".sg-info{display:grid;gap:10px;margin:4px 0 16px}" +
      ".sg-info>div{display:grid;gap:2px;padding:12px 14px;border-radius:12px;border:1px solid rgba(129,140,248,.35);background:rgba(129,140,248,.10);font-size:14px;line-height:1.45;text-align:left}" +
      ".sg-info a{justify-self:start;margin-top:6px;padding:7px 14px;border-radius:999px;background:#818cf8;color:#0b0b0d;font-weight:700;text-decoration:none}" +
      ".account-msg.is-error:not(:empty){padding:12px 14px;border-radius:12px;border:1px solid rgba(248,113,113,.45);background:rgba(248,113,113,.12);line-height:1.45}" +
      ".account-msg.sg-closed{display:grid;justify-items:center;gap:6px;text-align:center;padding:18px 16px!important;color:inherit}" +
      ".sg-closed b{font-size:17px}.sg-closed i{font-style:normal;font-size:30px;line-height:1}" +
      ".sg-closed a{margin-top:8px;padding:10px 20px;border-radius:999px;background:#d4d820;color:#111;font-weight:700;text-decoration:none}";
    document.head.append(style);
  }
  function sgPrettyMessage(box) {
    function draw() {
      if (box.querySelector("b")) return;
      if (box.textContent.indexOf("Sign-up is closed") !== 0) { box.classList.remove("sg-closed"); return; }
      var mail = el("a", "", "Email us"); mail.href = "mailto:" + CONTACT + "?subject=StudyGuide%20access";
      box.classList.add("sg-closed");
      box.replaceChildren(el("i", "", "\ud83d\udd12"), el("b", "", "Sign-up is closed"),
        el("span", "", "Your email is not approved yet. Send us a message and we will let you in."), mail, el("small", "", CONTACT));
      box.scrollIntoView({ block: "nearest" });
    }
    new MutationObserver(draw).observe(box, { childList: true });
    draw();
  }

  // ---------- show / hide password ----------
  function sgEye(input) {
    if (!document.getElementById("sg-eye-style")) {
      var style = el("style"); style.id = "sg-eye-style";
      style.textContent = ".sg-pass{position:relative;display:block;width:100%}.sg-pass input{width:100%;box-sizing:border-box;padding-right:48px!important}" +
        ".sg-pass button.sg-eye{position:absolute!important;right:4px;top:50%;transform:translateY(-50%);width:40px!important;height:36px!important;margin:0!important;padding:0!important;display:flex;align-items:center;justify-content:center;background:transparent!important;border:0!important;box-shadow:none!important;color:#818cf8!important;cursor:pointer}";
      document.head.append(style);
    }
    var open = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
    var holder = el("div", "sg-pass"), eye = el("button", "sg-eye"); eye.type = "button";
    input.replaceWith(holder); holder.append(input, eye);
    function draw() {
      var shown = input.type === "text";
      eye.innerHTML = open + (shown ? '<path d="M4 4l16 16"/>' : "") + "</svg>";
      eye.setAttribute("aria-label", shown ? "Hide password" : "Show password");
    }
    eye.addEventListener("click", function () { input.type = input.type === "password" ? "text" : "password"; draw(); });
    draw();
  }

  // ---------- library ----------
  function loadLib() {
    if (sb) return Promise.resolve(sb);
    return new Promise(function (resolve, reject) {
      function make() {
        sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
        sb.auth.onAuthStateChange(function (event, s) {
          session = s;
          if (s && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) { setTimeout(checkAccess, 0); setTimeout(ping, 0); setTimeout(onSignedIn, 1500); }
          if (event === "PASSWORD_RECOVERY") openModal("newpass");
          if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED") renderBox();
          if (event === "SIGNED_IN" && !ready && !syncing) setTimeout(function () { pull().catch(function (e) { console.error("StudyGuide sync failed:", e); setStatus("Could not sync"); }); }, 0);
        });
        resolve(sb);
      }
      if (window.supabase && window.supabase.createClient) return make();
      var s = document.createElement("script"); s.src = VENDOR; s.onload = make;
      s.onerror = function () { reject(new Error("Could not load the sign-in service. Check your internet and try again.")); };
      document.head.appendChild(s);
    });
  }

  // ---------- let a short sidebar scroll ----------
  function sgFitSidebar() {
    var side = $(".sidebar"), menu = $(".sidebar .account-menu");
    if (!side) return;
    if (!document.getElementById("sg-sidebar-style")) {
      var style = el("style"); style.id = "sg-sidebar-style";
      style.textContent = ".sidebar.sg-scroll{overflow-y:auto!important;overscroll-behavior:contain;max-height:100vh;max-height:100dvh;box-sizing:border-box;padding-bottom:calc(20px + env(safe-area-inset-bottom))!important}.sidebar.sg-scroll>*{flex-shrink:0}";
      document.head.append(style);
    }
    // Leave it alone when the account menu is a pop-out, so the pop-out is not clipped.
    var popout = menu && /absolute|fixed/.test(getComputedStyle(menu).position);
    side.classList.toggle("sg-scroll", !popout);
  }
  window.addEventListener("resize", sgFitSidebar);

  // ---------- clear account buttons ----------
  function sgAccountButtons() {
    var side = $(".sidebar"), box = $(".sidebar .account-box.is-user");
    if (!side || !box) return;
    if (!document.getElementById("sg-account-style")) {
      var style = el("style"); style.id = "sg-account-style";
      style.textContent =
        ".sidebar .account-menu .account-signout{display:block!important;width:100%!important;box-sizing:border-box;margin:8px 0 0!important;padding:10px 12px!important;border-radius:10px!important;border:1px solid rgba(165,180,252,.45)!important;background:rgba(129,140,248,.18)!important;color:#fff!important;font-size:14px!important;font-weight:700!important;text-align:center!important;text-decoration:none!important;cursor:pointer}" +
        ".sidebar .account-menu .account-signout:first-of-type{background:#4f46e5!important;border-color:#6366f1!important}" +
        ".sidebar .account-menu .account-signout:last-of-type{background:rgba(248,113,113,.16)!important;border-color:rgba(248,113,113,.55)!important;color:#fecaca!important}" +
        ".sidebar.sg-scroll>.account-box.is-user{position:sticky;bottom:0;margin-top:auto;padding-bottom:10px;z-index:5}";
      document.head.append(style);
    }
    // Solid backing, so menu links do not show through while they scroll underneath.
    var bg = getComputedStyle(side).backgroundColor;
    box.style.backgroundColor = side.classList.contains("sg-scroll") ? (bg === "rgba(0, 0, 0, 0)" ? "#111a2e" : bg) : "";
  }

  // ---------- readable headings in pop-up boxes ----------
  (function () {
    var style = document.createElement("style");
    style.id = "sg-heading-style";
    style.textContent = ".account-card h1,.account-card h2,.account-card h3,.account-card h4{color:inherit!important}";
    document.head.appendChild(style);
  })();

  // ---------- lose access while the app is open ----------
  setInterval(async function () {
    if (!sb || !session || lock || document.hidden) return;
    var still = await sb.rpc("has_access");
    if (still.data === false) checkAccess();
  }, 60000);

  // ---------- sidebar box ----------
  var box = null;
  function renderBox() {
    var side = $(".sidebar");
    if (!side) return;
    if (!box) { box = el("div", "account-box"); side.append(box); }
    box.replaceChildren(); box.classList.remove("is-user", "is-open");
    if (!session) {
      var btn = el("button", "account-signin"); btn.type = "button";
      btn.append(el("strong", "", "Sign in"), el("small", "", "Save your progress on any device"));
      btn.addEventListener("click", function () { openModal("signin"); });
      box.append(btn);
      return;
    }
    var email = (session.user && session.user.email) || "Your account";
    box.classList.add("is-user");
    var avatar = el("button", "account-avatar", email.charAt(0).toUpperCase()); avatar.type = "button";
    avatar.setAttribute("aria-label", "Account menu");
    avatar.addEventListener("click", function () { box.classList.toggle("is-open"); });
    var menu = el("div", "account-menu"); menu.append(el("strong", "", email));
    var sync = el("small", "", statusText || "Progress saved"); sync.id = "account-sync"; menu.append(sync);
    var out = el("button", "account-signout", "Sign out"); out.type = "button"; out.addEventListener("click", signOut);
    var join = el("button", "account-signout", "Join school"); join.type = "button";
    join.addEventListener("click", async function () {
      var code = window.prompt("Enter your school code. Your school will be able to see your name, progress and activity once a parent or guardian consents.");
      if (!code) return;
      var r = await sb.rpc("join_school", { p_code: code });
      window.alert(r.error ? r.error.message : "You have joined " + r.data + ".");
    });
    var tasks = el("button", "account-signout", "My classwork"); tasks.type = "button"; tasks.addEventListener("click", showAssignments);
    menu.append(tasks, join, out); box.append(avatar, menu); sgFitSidebar(); sgAccountButtons();
  }

  async function signOut() {
    if (!window.confirm("Sign out? Your progress stays saved in your account and is removed from this device.")) return;
    try { clearTimeout(pushTimer); await push(); } catch (e) {}
    await sb.auth.signOut();
    SYNCED.concat([SYNC_META]).forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    location.assign("/dashboard");
  }

  // ---------- modal ----------
  var modal = null;
  function closeModal() { if (modal) { modal.remove(); modal = null; document.body.classList.remove("account-modal-open"); } }
  function friendly(err) {
    var m = String((err && err.message) || err || "");
    if (/invalid login/i.test(m)) return "Wrong email or password.";
    if (/email not confirmed/i.test(m)) return "Please confirm your email first. Check your inbox.";
    if (/rate limit|too many/i.test(m)) return "Too many tries. Please wait a few minutes and try again.";
    if (/password should be/i.test(m)) return "Choose a stronger password (at least 8 characters).";
    if (/network|failed to fetch/i.test(m)) return "No connection. Check your internet and try again.";
    return m || "Something went wrong. Please try again.";
  }

  function openModal(mode) {
    closeModal();
    modal = el("div", "account-modal");
    modal.addEventListener("click", function (e) { if (e.target === modal && session) closeModal(); });
    var card = el("div", "account-card"); card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true");
    var close = el("button", "account-close", "\u00d7"); close.type = "button"; close.setAttribute("aria-label", "Close"); close.addEventListener("click", closeModal);
    var title = el("h3"); var sub = el("p", "account-sub");
    var msg = el("p", "account-msg"); msg.setAttribute("role", "status");
    card.append(close, title, sub);
    if (!session) {
      sgStyles();
      var info = el("div", "sg-info");
      var mail = el("a", "", "Email us to get access"); mail.href = "mailto:" + CONTACT + "?subject=StudyGuide%20access";
      var newHere = el("div"); newHere.append(el("strong", "", "New here?"), el("span", "", "Your email must be approved before you sign up."), mail);
      var pupil = el("div"); pupil.append(el("strong", "", "School student?"), el("span", "", "Tap Create an account and enter your school code."));
      info.append(newHere, pupil);
      card.append(info);
      setTimeout(function () { var box = card.querySelector(".account-msg"); if (box) sgPrettyMessage(box); }, 0);
    }
    if (!session) { close.style.display = "none"; modal.style.background = "#0b0b0d"; modal.style.zIndex = "2147483646"; }

    var form = el("form", "account-form"); form.noValidate = true;
    function field(label, type, name, auto) {
      var wrap = el("label", "account-field"); wrap.append(el("span", "", label));
      var input = document.createElement("input"); input.type = type; input.name = name; input.autocomplete = auto; input.required = true;
      wrap.append(input); return { wrap: wrap, input: input };
    }
    var email = field("Email", "email", "email", "email");
    var pass = field("Password", "password", "password", mode === "signup" ? "new-password" : "current-password");
    var submit = el("button", "btn btn-primary account-submit"); submit.type = "submit";
    form.append(email.wrap, pass.wrap, submit);
    var again = field("Confirm password", "password", "confirm_password", "new-password");
    if (mode === "signup" || mode === "newpass") form.insertBefore(again.wrap, submit);
    sgEye(pass.input); sgEye(again.input);
    var fullName = field("Full name", "text", "full_name", "name");
    if (mode === "signup") form.prepend(fullName.wrap);
    var schoolField = field("School code (students only)", "text", "school_code", "off"); schoolField.input.required = false;
    if (mode === "signup") form.insertBefore(schoolField.wrap, submit);

    var google = el("button", "btn btn-outline account-google"); google.type = "button";
    google.append(el("span", "account-g", "G"), document.createTextNode("Continue with Google"));
    var or = el("div", "account-or", "or");
    var links = el("div", "account-links");
    var toggle = el("button", "account-link"); toggle.type = "button";
    var forgot = el("button", "account-link", "Forgot password?"); forgot.type = "button";

    function busy(b) { submit.disabled = b; google.disabled = b; }
    function say(text, bad) { msg.textContent = text; msg.className = "account-msg" + (bad ? " is-error" : " is-ok"); }

    if (mode === "newpass") {
      title.textContent = "Set a new password"; sub.textContent = "Choose a new password for your account.";
      email.wrap.hidden = true; email.input.required = false; submit.textContent = "Save password";
      card.append(form, msg);
    } else {
      var signup = mode === "signup";
      title.textContent = signup ? "Create your account" : "Sign in";
      sub.textContent = "Save your progress and continue on any device.";
      submit.textContent = signup ? "Create account" : "Sign in";
      toggle.textContent = signup ? "I already have an account" : "Create an account";
      toggle.addEventListener("click", function () { openModal(signup ? "signin" : "signup"); });
      links.append(toggle); if (!signup) links.append(forgot);
      card.append(google, or, form, links, msg);
      card.append(el("p", "account-fine", "We store your email and your study progress to sync them. Nothing is sold or shared. The StudyGuide admin can see your name, email, progress and activity, including tutor replies and feedback."));
    }
    modal.append(card); document.body.append(modal); document.body.classList.add("account-modal-open");
    (mode === "newpass" ? pass.input : email.input).focus();

    google.addEventListener("click", async function () {
      busy(true); say("Opening Google...");
      try { await loadLib(); var r = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/dashboard" } }); if (r.error) throw r.error; }
      catch (e) { say(friendly(e), true); busy(false); }
    });
    forgot.addEventListener("click", async function () {
      var addr = email.input.value.trim();
      if (!addr) { say("Type your email above first, then tap Forgot password.", true); email.input.focus(); return; }
      busy(true);
      try { await loadLib(); var r = await sb.auth.resetPasswordForEmail(addr, { redirectTo: location.origin + "/dashboard" }); if (r.error) throw r.error; say("If that email has an account, a reset link is on its way."); }
      catch (e) { say(friendly(e), true); } finally { busy(false); }
    });
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var addr = email.input.value.trim(), pw = pass.input.value;
      if (mode !== "newpass" && !/^\S+@\S+\.\S+$/.test(addr)) { say("Enter a valid email address.", true); email.input.focus(); return; }
      if (mode !== "signin" && pw.length < 8) { say("Use at least 8 characters for your password.", true); pass.input.focus(); return; }
      if (mode !== "signin" && pw !== again.input.value) { say("The two passwords do not match.", true); again.input.focus(); return; }
      if (!pw) { say("Enter your password.", true); pass.input.focus(); return; }
      if (mode === "signup" && fullName.input.value.trim().length < 3) { say("Enter your full name.", true); fullName.input.focus(); return; }
      busy(true); say("Please wait...");
      try {
        await loadLib();
        if (mode === "newpass") {
          var u = await sb.auth.updateUser({ password: pw }); if (u.error) throw u.error;
          say("Password updated."); setTimeout(closeModal, 1200);
        } else if (mode === "signup") {
          var s = await sb.auth.signUp({ email: addr, password: pw, options: { emailRedirectTo: location.origin + "/dashboard", data: { full_name: fullName.input.value.trim().slice(0, 80), school_code: schoolField.input.value.trim().toUpperCase() } } });
          if (s.error) throw s.error;
          if (s.data && s.data.session) { closeModal(); } else { say("Almost done. Open the email we sent you and confirm your address, then sign in."); }
        } else {
          var r = await sb.auth.signInWithPassword({ email: addr, password: pw }); if (r.error) throw r.error;
          closeModal();
        }
      } catch (e) { say(friendly(e), true); } finally { busy(false); }
    });
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && session) closeModal(); });

  // ---------- start ----------
  async function start() {
    renderBox();
    try { if (sessionStorage.getItem("sg-synced-toast")) { sessionStorage.removeItem("sg-synced-toast"); if (typeof showToast === "function") showToast("Your saved progress was loaded.", "success"); } } catch (e) {}
    var refused = new URLSearchParams(location.hash.slice(1)).get("error_description") || new URLSearchParams(location.search).get("error_description");
    var oauthReturn = /[#?&](access_token|code|error_description)=/.test(location.hash + location.search);
    if (!hasStoredSession() && !oauthReturn) { openModal("signin"); return; }   // guests: do not load the library at all
    try { await loadLib(); } catch (e) { openModal("signin"); return; }
    var got = await sb.auth.getSession();
    session = got.data && got.data.session;
    renderBox();
    if (!session) openModal("signin");
    if (!session && refused) { var note = $(".account-msg"); note.textContent = refused.replace(/%40/gi, "@"); note.className = "account-msg is-error"; }
    if (session) { try { await pull(); } catch (e) { setStatus("Could not sync"); } finally { ready = true; } }
  }
  start();
})();