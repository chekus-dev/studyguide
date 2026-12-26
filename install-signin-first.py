# Run from the studyguide folder: python3 install-signin-first.py
import re
from pathlib import Path

SCRIPT = r'''<script id="sg-signin-first">
/* attach the sign-in to AI requests, even ones sent as the page opens */
(function () {
  var real = window.fetch.bind(window);
  var AI = /^\/(chat|drill|exam-questions|exam-mark|transcribe|resources|video-search)$/;
  window.sgEarly = [];
  function stored() {
    try {
      var key = Object.keys(localStorage).filter(function (k) { return /^sb-.+-auth-token$/.test(k); })[0];
      var saved = key && JSON.parse(localStorage.getItem(key));
      return saved && saved.expires_at * 1000 > Date.now() + 60000 ? saved.access_token : null;
    } catch (e) { return null; }
  }
  async function token() {
    var found = stored();
    if (found) return found;
    for (var i = 0; i < 100 && !window.sgToken; i++) await new Promise(function (done) { setTimeout(done, 100); });
    return window.sgToken ? window.sgToken() : null;
  }
  window.fetch = function (input, init) {
    var url;
    try { url = new URL(input, location.href); } catch (e) { return real(input, init); }
    if (typeof input !== "string" || url.origin !== location.origin || !AI.test(url.pathname)) return real(input, init);
    if (new Headers((init && init.headers) || {}).has("Authorization")) return real(input, init);
    var early = !window.sgToken;
    var request = token().then(function (value) {
      var options = Object.assign({}, init);
      if (value) {
        var headers = new Headers(options.headers || {});
        headers.set("Authorization", "Bearer " + value);
        options.headers = headers;
      }
      return real(input, options);
    });
    if (early) window.sgEarly.push({ input: input, init: init, copy: request.then(function (r) { return r.clone(); }).catch(function () { return null; }) });
    return request;
  };
})();
</script>'''

HOOK = '''  // ---------- requests sent before this file loaded ----------
  window.sgToken = function () { return freshSession().then(function (s) { return s && s.access_token; }); };
  (window.sgEarly || []).splice(0).forEach(function (early) {
    early.copy.then(function (response) {
      return freshSession().then(function () { if (session && response && response.ok) track(early.input, early.init, response); });
    }).catch(function () {});
  });

  // ---------- drill pass or fail ----------'''

account = Path("public/account.js")
a = account.read_text(encoding="utf-8")
if "window.sgToken" not in a:
    marker = "  // ---------- drill pass or fail ----------"
    if a.count(marker) != 1 or "function freshSession(" not in a:
        raise SystemExit("Nothing changed. Run install-signin-wait.py first.")
    a = a.replace(marker, HOOK)

pages = {}
for page in Path("public").glob("*.html"):
    if page.name in ("admin.html", "for-schools.html"):
        continue
    text = page.read_text(encoding="utf-8")
    if 'id="sg-signin-first"' in text:
        continue
    new, found = re.subn(r"<head(\s[^>]*)?>", lambda m: m.group(0) + "\n" + SCRIPT, text, count=1, flags=re.I)
    if found:
        pages[page] = new

account.write_text(a, encoding="utf-8")
for page, text in pages.items():
    page.write_text(text, encoding="utf-8")
print("Done. Pages updated:", ", ".join(sorted(p.name for p in pages)) or "none (already done)")
