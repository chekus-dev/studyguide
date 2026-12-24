# Turning on accounts (optional)

Without these steps StudyGuide works exactly as before (guests only).

1. Create a free project at https://supabase.com.
2. SQL Editor: paste and run `supabase-setup.sql`.
3. Project Settings > API: copy the **Project URL** and the **anon public** key.
4. Add to `.env` (and to your host's environment variables), then restart:
   ```
   SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   SUPABASE_ANON_KEY=your-anon-public-key
   ```
   Never put the `service_role` key anywhere in this project.
5. Authentication > URL Configuration: set **Site URL** to your website address and add
   `https://YOUR-DOMAIN/dashboard` (and `http://localhost:3001/dashboard` for testing) to **Redirect URLs**.
6. Email sign-up works straight away. Under Authentication > Providers > Email you can keep "Confirm email" on (recommended).
   Supabase's built-in email sender is limited to a few emails per hour; for real use add your own SMTP (Authentication > SMTP Settings).
7. Google sign-in (optional): Authentication > Providers > Google. Create OAuth credentials in Google Cloud Console
   (Web application) and use the callback URL Supabase shows you. Paste the Client ID and Secret into Supabase.
