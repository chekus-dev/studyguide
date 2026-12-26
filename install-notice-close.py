# Run from the studyguide folder, after install-notice.py: python3 install-notice-close.py
from pathlib import Path

account = Path("public/account.js")
a = account.read_text(encoding="utf-8")

def patch(old, new):
    global a
    if a.count(old) != 1:
        raise SystemExit("Nothing changed. Could not match: " + old)
    a = a.replace(old, new)

if "sg-notice-off" not in a:
    patch("if (!open) return;\n",
          'if (!open) return;\n    var key = r.data.map(function (x) { return x.id; }).join(",");\n    try { if (sessionStorage.getItem("sg-notice-off") === key) return; } catch (e) { /* storage blocked */ }\n')
    patch('notice.addEventListener("click", showAssignments);',
          '''var cross = el("span", "", "\\u00d7"); cross.setAttribute("aria-label", "Close"); cross.style.cssText = "display:inline-block;margin-left:12px;font-size:22px;line-height:1;vertical-align:middle";
    notice.append(cross);
    notice.addEventListener("click", function (e) {
      try { sessionStorage.setItem("sg-notice-off", key); } catch (err) { /* storage blocked */ }
      notice.remove(); notice = null;
      if (e.target !== cross) showAssignments();
    });''')

account.write_text(a, encoding="utf-8")
print("Done.")
