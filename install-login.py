# Run from the studyguide folder: python3 install-login.py
from pathlib import Path

server, account = Path("server.js"), Path("public/account.js")
s, a = server.read_text(encoding="utf-8"), account.read_text(encoding="utf-8")

def patch(text, old, new):
    if new in text:
        return text
    if text.count(old) != 1:
        raise SystemExit("Nothing changed. Could not match: " + old)
    return text.replace(old, new)

# server: no AI for people who are not signed in
line = "const id = await userIdFromToken(req);"
s = patch(s, line, line + '\n  if (AUTH_ENABLED && !id) return res.status(401).json({ error: "Sign in to use StudyGuide." });')

# browser: a sign-in screen that cannot be closed
a = patch(a, "if (!hasStoredSession() && !oauthReturn) return;", 'if (!hasStoredSession() && !oauthReturn) { openModal("signin"); return; }')
a = patch(a, "try { await loadLib(); } catch (e) { return; }", 'try { await loadLib(); } catch (e) { openModal("signin"); return; }')
a = patch(a, "session = got.data && got.data.session;\n    renderBox();", 'session = got.data && got.data.session;\n    renderBox();\n    if (!session) openModal("signin");')
a = patch(a, "card.append(close, title, sub);", 'card.append(close, title, sub);\n    if (!session) { close.style.display = "none"; modal.style.background = "#0b0b0d"; }')
a = patch(a, "if (e.target === modal) closeModal();", "if (e.target === modal && session) closeModal();")
a = patch(a, 'if (e.key === "Escape") closeModal();', 'if (e.key === "Escape" && session) closeModal();')
a = a.replace(" Guests can keep using StudyGuide without an account.", "")

server.write_text(s, encoding="utf-8")
account.write_text(a, encoding="utf-8")
print("Done. Visitors must now sign in.")
