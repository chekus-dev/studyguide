# Run from the studyguide folder: python3 install-features.py
from pathlib import Path

server, account = Path("server.js"), Path("public/account.js")
s, a = server.read_text(encoding="utf-8"), account.read_text(encoding="utf-8")

def patch(text, old, new):
    if text.count(old) != 1:
        raise SystemExit("Nothing changed. Could not match: " + old)
    return text.replace(old, new)

if "/for-schools" not in s:
    s = patch(s, "app.get(['/admin', '/school'],",
        "app.get('/for-schools', (req, res) => res.sendFile(require('path').join(__dirname, 'public', 'for-schools.html')));\napp.get(['/admin', '/school'],")

if "showAssignments" not in a:
    a = patch(a, "  // ---------- library ----------", r'''  // ---------- assignments from the school ----------
  async function showAssignments() {
    var r = await sb.rpc("my_assignments");
    if (r.error) { window.alert(r.error.message); return; }
    var back = el("div");
    back.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px";
    var card = el("div");
    card.style.cssText = "background:#19191d;color:#eee;border-radius:14px;padding:20px;width:100%;max-width:460px;max-height:85vh;overflow:auto";
    card.append(el("h3", "", "My assignments"));
    r.data.forEach(function (x) {
      var item = el("div"); item.style.cssText = "border-top:1px solid #333;padding:12px 0";
      var state = !x.total ? "Not started" : x.done >= x.total ? "Finished" : x.done + " of " + x.total + " steps";
      item.append(el("strong", "", (x.subject ? x.subject + ": " : "") + x.topic),
        el("div", "", state + (x.due ? " | Due " + x.due : "")));
      card.append(item);
    });
    card.append(el("p", "", r.data.length ? "To do one, create a lesson in My Lessons and type the topic exactly as shown." : "No assignments yet."));
    var close = el("button", "btn btn-primary", "Close"); close.type = "button";
    close.addEventListener("click", function () { back.remove(); });
    card.append(close); back.append(card); document.body.append(back);
  }

  // ---------- library ----------''')
    a = patch(a, "menu.append(join, out);",
        'var tasks = el("button", "account-signout", "My assignments"); tasks.type = "button"; tasks.addEventListener("click", showAssignments);\n    menu.append(tasks, join, out);')

server.write_text(s, encoding="utf-8")
account.write_text(a, encoding="utf-8")
print("Done.")
