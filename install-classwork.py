# Run from the studyguide folder: python3 install-classwork.py
import re
from pathlib import Path

account = Path("public/account.js")
a = account.read_text(encoding="utf-8")

NEW = r'''async function showAssignments() {
    var r = await sb.rpc("my_assignments");
    if (r.error) { window.alert(r.error.message); return; }
    var back = el("div");
    back.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:12px";
    var card = el("div");
    card.style.cssText = "background:#19191d;color:#eee;border-radius:14px;padding:18px;width:100%;max-width:520px;max-height:88vh;overflow:auto;text-align:left";
    var close = el("button", "btn btn-primary", "Close"); close.type = "button";
    close.addEventListener("click", function () { back.remove(); if (typeof notifyAssignments === "function") notifyAssignments(); });
    card.append(el("h3", "", "My classwork and assignments"));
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
  }'''

if "submit_work" not in a:
    a, found = re.subn(r"async function showAssignments\(\) \{.*?back\.append\(card\); document\.body\.append\(back\);\n  \}", lambda m: NEW, a, flags=re.S)
    if found != 1:
        raise SystemExit("Nothing changed. Run install-features.py first.")
    a = a.replace('"My assignments")', '"My classwork")')

account.write_text(a, encoding="utf-8")
print("Done.")
