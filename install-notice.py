# Run from the studyguide folder, after install-features.py: python3 install-notice.py
from pathlib import Path

account = Path("public/account.js")
a = account.read_text(encoding="utf-8")

def patch(old, new):
    global a
    if a.count(old) != 1:
        raise SystemExit("Nothing changed. Could not match: " + old)
    a = a.replace(old, new)

if "notifyAssignments" not in a:
    patch("  // ---------- library ----------", r'''  // ---------- notice for unfinished assignments ----------
  var notice = null;
  async function notifyAssignments() {
    var r = await sb.rpc("my_assignments");
    if (r.error) { console.warn("Assignments:", r.error.message); return; }
    var open = (r.data || []).filter(function (x) { return !x.total || x.done < x.total; }).length;
    if (notice) { notice.remove(); notice = null; }
    if (!open) return;
    notice = el("button", "", "You have " + open + (open === 1 ? " assignment" : " assignments") + " to do. Tap to view.");
    notice.type = "button";
    notice.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;width:max-content;max-width:92vw;padding:14px 20px;border:0;border-radius:12px;background:#d4d820;color:#111;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.45);cursor:pointer";
    notice.addEventListener("click", showAssignments);
    document.body.append(notice);
  }

  // ---------- library ----------''')
    patch("if (r.data === true) {", "if (r.data === true) { notifyAssignments();")

account.write_text(a, encoding="utf-8")
print("Done.")
