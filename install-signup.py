# Run from the studyguide folder, after install-access.py: python3 install-signup.py
from pathlib import Path

account = Path("public/account.js")
a = account.read_text(encoding="utf-8")

def patch(old, new):
    global a
    if a.count(old) != 1:
        raise SystemExit("Nothing changed. Could not match: " + old)
    a = a.replace(old, new)

if "schoolField" not in a:
    # sign-up form: school code for students
    patch('if (mode === "signup") form.prepend(fullName.wrap);',
          'if (mode === "signup") form.prepend(fullName.wrap);\n    var schoolField = field("School code (students only)", "text", "school_code", "off"); schoolField.input.required = false;\n    if (mode === "signup") form.insertBefore(schoolField.wrap, submit);')
    patch("data: { full_name: fullName.input.value.trim().slice(0, 80) }",
          "data: { full_name: fullName.input.value.trim().slice(0, 80), school_code: schoolField.input.value.trim().toUpperCase() }")
    # students join their school automatically
    patch("if (lock) return;\n    closeModal();",
          'var saved = (session.user.user_metadata || {}).school_code;\n    if (saved) { var joined = await sb.rpc("join_school", { p_code: saved }); if (!joined.error) { location.reload(); return; } }\n    if (lock) return;\n    closeModal();')
    # say why Google sign-up was refused
    patch("var oauthReturn = ",
          'var refused = new URLSearchParams(location.hash.slice(1)).get("error_description") || new URLSearchParams(location.search).get("error_description");\n    var oauthReturn = ')
    patch('if (!session) openModal("signin");',
          'if (!session) openModal("signin");\n    if (!session && refused) { var note = $(".account-msg"); note.textContent = refused; note.className = "account-msg is-error"; }')
    patch('"New here? Contact " + CONTACT + " for access. School students: create an account, then enter your school code."',
          '"New here? Email " + CONTACT + " first. Sign-up works only after your email is approved. School students: create an account with your school code."')

account.write_text(a, encoding="utf-8")
print("Done.")
