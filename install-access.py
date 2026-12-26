# Run from the studyguide folder: python3 install-access.py
from pathlib import Path

# Change this to how visitors should reach you (email or WhatsApp number).
CONTACT = "chekusjoseph@yahoo.com"

server, account = Path("server.js"), Path("public/account.js")
s, a = server.read_text(encoding="utf-8"), account.read_text(encoding="utf-8")

def patch(text, old, new):
    if text.count(old) != 1:
        raise SystemExit("Nothing changed. Could not match: " + old)
    return text.replace(old, new)

SERVER = r'''// ---------- only approved people may use the AI ----------
const accessCache = new Map();
async function hasAccess(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if ((accessCache.get(token) || 0) > Date.now()) return true;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/has_access`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(5000)
    });
    if (!r.ok || (await r.json()) !== true) return false;
    if (accessCache.size > 5000) accessCache.clear();
    accessCache.set(token, Date.now() + 5 * 60000);
    return true;
  } catch { return false; }
}

app.use(AI_ROUTES, async (req, res, next) => {'''

LOCK = r'''  // ---------- visitors need approval ----------
  var CONTACT = __CONTACT__;
  var lock = null;
  async function checkAccess() {
    if (!sb || !session) return;
    var r = await sb.rpc("has_access");
    if (r.error) { console.warn("Access check failed:", r.error.message); return; }
    if (r.data === true) { if (lock) { lock.remove(); lock = null; } return; }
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
      el("p", "", "To use StudyGuide, contact us first: " + CONTACT),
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
  }

  // ---------- library ----------'''.replace("__CONTACT__", repr(CONTACT))

if "function checkAccess(" not in a:
    a = patch(a, "  // ---------- library ----------", LOCK)
    a = patch(a, "setTimeout(ping, 0);", "setTimeout(checkAccess, 0); setTimeout(ping, 0);")
    a = patch(a, "card.append(close, title, sub);", 'card.append(close, title, sub);\n    if (!session) card.append(el("p", "account-fine", "New here? Contact " + CONTACT + " for access. School students: create an account, then enter your school code."));')
if "function hasAccess(" not in s:
    s = patch(s, "app.use(AI_ROUTES, async (req, res, next) => {", SERVER)
    line = "const id = await userIdFromToken(req);"
    start = s.index(line)
    end = s.index("const key = id ||", start)
    s = s[:end] + 'if (AUTH_ENABLED && !(await hasAccess(req))) return res.status(403).json({ error: "You do not have access yet. Please contact us." });\n  ' + s[end:]

server.write_text(s, encoding="utf-8")
account.write_text(a, encoding="utf-8")
print("Done.")
