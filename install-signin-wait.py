# Run from the studyguide folder: python3 install-signin-wait.py
import re
from pathlib import Path

account = Path("public/account.js")
a = account.read_text(encoding="utf-8")

NEW = r'''window.fetch = function (input, init) {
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
  }'''

if "function freshSession(" not in a:
    a, found = re.subn(r"window\.fetch = function \(input, init\) \{.*?return request;\n  \};", lambda m: NEW, a, flags=re.S)
    if found != 1:
        raise SystemExit("Nothing changed. Could not find the request code.")

account.write_text(a, encoding="utf-8")
print("Done.")
