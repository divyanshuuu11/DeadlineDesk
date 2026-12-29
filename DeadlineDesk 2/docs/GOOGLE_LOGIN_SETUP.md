# Google Login through Supabase Auth — DeadlineDesk OS

DeadlineDesk now uses **Supabase Authentication** for the **Continue with Google** button. Firebase is no longer used. Guest mode remains available.

## Configure the provider once

1. Create a project at https://supabase.com/dashboard
2. Copy the **Project URL** and **publishable key** (starting with `sb_publishable_`) from Supabase Project Settings → API Keys. **Do not use `sb_secret_` or service-role keys.**
3. Supabase → Authentication → URL Configuration: set **Site URL** to `https://deadlinedesk-psi.vercel.app` and add the exact URL `https://deadlinedesk-psi.vercel.app/` to your Redirect URLs. Include a preview hostname only if you need to test it.
4. Supabase → Authentication → Providers → Google: copy the project's **Callback URL**; it normally looks like `https://<project-ref>.supabase.co/auth/v1/callback`.
5. In the Google Auth Platform console (https://console.cloud.google.com/apis/credentials), configure the OAuth consent screen and create a **Web application** OAuth client:
   - Authorized JavaScript origin: `https://deadlinedesk-psi.vercel.app`
   - Authorized redirect URI: **exactly the Supabase Callback URL**, NOT the DeadlineDesk website URL.
   - While in Google OAuth testing mode, configure appropriate test users.
6. Paste your **Google OAuth Client ID and Client Secret** into Supabase → Authentication → Providers → Google and enable Google. **Keep the Google secret only inside Supabase.**
7. In the existing Vercel **deadlinedesk** project → Settings → Environment Variables, configure **Production**:
   - `SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `SUPABASE_PUBLISHABLE_KEY` = public key starting with `sb_publishable_`
8. Redeploy production. `https://deadlinedesk-psi.vercel.app/api/supabase-config` should report `"configured":true`.
9. Test **Sign in → Continue with Google**, verify the return to your website, display name, and **Sign out**.

Read the current Supabase docs for provider setup and redirects:
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/reference/javascript/auth-signinwithoauth

For localhost development, set these same public values in private `.env.local`; also allow your local site URL in Supabase redirect configuration.

## Privacy and limitations

**Account authentication is not data sync or account data protection.** Your assignments are still in browser localStorage; PDFs are still stored in IndexedDB. They are not uploaded to Supabase, linked to a user ID, or synchronized across devices. Signing out does not delete them; Guest mode and anyone with the same browser profile can still see them.

Actual private data sync will need a user-owned database with Row Level Security plus protected file storage and careful migration. Do not expose secret keys or disable Row Level Security to make features work.

Google login also does not automatically protect the hosted DeskPilot AI API from anonymous requests.

## Troubleshooting

- Google button disabled: add the two Production environment variables in Vercel and redeploy.
- Google redirects fail: verify the Google Cloud authorized callback matches Supabase's project callback.
- User is not allowed: check Google OAuth consent screen / test users.
- Sign-in works but the phone has no assignments: local browser storage is device-specific.
