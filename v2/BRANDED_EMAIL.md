# Chance branded email — setup (prepared 2026-12-25, NOT live yet)

Goal: Chance auth emails (confirm sign-up, reset password, later magic
link / email change / invite) come from Chance's own domain with the
peach/cream/terracotta look, instead of Supabase's default sender.
Nothing here is bought, signed up for, or changed in the app. The
templates are ready to paste; the only blockers are founder decisions
(domain + provider) listed at the end.

## Where Chance stands today

- The app (`app.js`) currently sends exactly two auth emails:
  **Confirm sign up** (`sb.auth.signUp`, `emailRedirectTo` = current
  page) and **Reset password** (`sb.auth.resetPasswordForEmail`).
- There is **no magic-link, invite, or change-email UI yet** (login is
  email + password; Account Settings changes password, not email).
  Templates for those three are prepared anyway so they are branded
  the day the features ship — paste them now too, they are harmless.
- Until custom SMTP is on, Supabase's built-in sender is
  **test-only**: max **2 emails/hour for the whole project** (same on
  every plan), delivers **only to your Supabase organisation's team
  addresses** (others fail with "Email address not authorized"), and
  has no delivery SLA. That means real beta users outside the team
  cannot confirm sign-up or reset a password today. Custom SMTP is a
  **beta blocker**, not polish.
- Note: on the Free plan, projects created on/after 2026-06-03 cannot
  edit email templates at all until custom SMTP (or the Send Email
  hook, or a paid plan) is enabled. Chance's project is older, so
  templates may already be editable — but they would still send from
  Supabase's address at 2/hour to team addresses only.

## Templates in this repo

`email-templates/` — one file per Supabase template. Colours are the
exact app palette from `style.css` (bg `#FFF6EC`, card `#FFFBF5`,
ink `#403832`, muted `#8A7468`, peach-soft `#FBE3D3`, terracotta
`#C4664F`, terracotta-deep `#A94E38`); pill button like the app;
text `chance.` wordmark (email clients block/ignore SVG, and a hosted
logo PNG can replace it once the domain exists — keep it small,
Supabase advises few/no images in auth mail). No marketing copy, one
button, one fallback link, short subject — per Supabase deliverability
guidance. No user-provided data (name etc.) is interpolated, per
Supabase's sanitisation warning.

| File | Supabase template | Subject (paste separately) | Used by app today? |
|---|---|---|---|
| `confirm-signup.html` | Confirm sign up | `Confirm your email for Chance` | Yes |
| `reset-password.html` | Reset password | `Reset your Chance password` | Yes |
| `magic-link.html` | Magic link or OTP | `Your Chance sign-in link` | No UI yet |
| `email-change.html` | Change email address | `Confirm your new email for Chance` | No UI yet |
| `invite.html` | Invite user | `You're invited to Chance` | No UI yet |

Not prepared (not applicable yet): **Reauthentication** (6-digit code
for sensitive actions — Chance reauthenticates with the current
password instead) and the optional **security notifications**
(password changed, email changed, …). If those are ever turned on in
the dashboard, copy any template above and swap the text; the
email-changed notification is the only one that can use
`{{ .OldEmail }}`.

### Supabase template variables (Go template syntax, exact casing)

| Variable | Meaning | Used in our templates |
|---|---|---|
| `{{ .ConfirmationURL }}` | Full one-time link (verify endpoint + redirect back to Chance) | All five — button + fallback link. **Never edit or wrap it.** |
| `{{ .Token }}` | 6-digit one-time code alternative to the link | Not used: the app has no code-entry screen. Add only together with that UI (it also defeats link-prefetch scanners). |
| `{{ .TokenHash }}` | Hashed token to build a custom link | Not used: `ConfirmationURL` already redirects to the app page that handles recovery/confirmation. |
| `{{ .SiteURL }}` | Project Site URL from Auth settings | Not used in body (fewer links = better deliverability). |
| `{{ .RedirectTo }}` | Redirect passed by the app call | Not used; already embedded in `ConfirmationURL`. |
| `{{ .Email }}` | User's current email | Not used (avoid user data in auth mail). |
| `{{ .NewEmail }}` | New address — **Change email template only** | `email-change.html` |
| `{{ .OldEmail }}` | Old address — **Email-changed notification only** | — |
| `{{ .Data }}` | `user_metadata` (e.g. `first_name` from sign-up) | Deliberately not used: user-provided, Supabase warns to sanitise; a greeting is not worth the risk. |

Links expire after **1 hour** by default (Auth settings → email OTP
expiry); the template copy says so. If that setting is ever changed,
update the copy in all five files. Each link works **once**; some
corporate mail scanners pre-open links and burn them — the fallback
for a user is simply requesting a fresh link (see rate limits).

## Decisions needed from the founder (before any signup/purchase)

1. **Domain.** Chance has no domain in the repo (app lives on
   `sarkorbekshamshiddinov.github.io/Chance2/v2/`). Branded email
   needs a domain you own and can edit DNS for, e.g. `chance.app`,
   `getchance.pl`, `chance.dating` — availability/price NOT checked,
   nothing bought. A `.pl` domain fits the Poland-first launch.
2. **Sending subdomain + From address** (recommended shape):
   - Send auth mail from a dedicated subdomain so its reputation is
     separate from any future marketing mail:
     `no-reply@auth.<domain>` (Supabase's own recommendation), or
     `hello@<domain>` if you want replies to reach a real inbox.
   - Sender name: `Chance`.
   - `no-reply@` is fine only if nobody needs to reply; for beta,
     a monitored `hello@`/`support@` reply path builds trust.
     (Supabase custom SMTP sets one sender; Reply-To is not a
     separate field — replies go to the From address.)
3. **Provider** (options below; recommendation: Resend free tier).
4. **DMARC report inbox** — an address that can receive aggregate
   reports, e.g. `dmarc@<domain>` forwarded to your Gmail, or skip
   `rua=` at first.

## Provider options (checked 2026-12-25, no account created)

All of these are named in Supabase's custom-SMTP docs and work by
pasting host/port/username/password into Supabase. Prices/limits
change — re-check on the day you sign up.

| Provider | Free tier | Paid entry | SMTP settings for Supabase | Notes |
|---|---|---|---|---|
| **Resend** (recommended) | 3,000/mo, max 100/day, 3 domains | Pro $20/mo, 50,000 | host `smtp.resend.com`, port `465`, user `resend`, password = API key (Sending access) | Easiest setup, has a Supabase guide; free tier covers a 20–50 person beta many times over. EU sending region available (`eu-west-1`). |
| Postmark | 100/mo (test only) | Basic $15/mo, 10,000 | host `smtp.postmarkapp.com`, port `587`, user+password = Server API token | Best-in-class transactional deliverability; free tier too small for beta. |
| Amazon SES | No fixed free quota (AWS credits for new accounts) | ~$0.10 per 1,000 | host `email-smtp.<region>.amazonaws.com`, port `465`/`587`, IAM-generated SMTP credentials | Cheapest at scale, most setup: sandbox exit request, domain identity, region-matched credentials. Overkill for beta. |
| Brevo / ZeptoMail / Twilio SendGrid | Various small free tiers | Various | Provider dashboard shows host/port/credentials | All fine; no advantage over Resend for Chance today. SendGrid free is a 60-day trial. |

Whatever the provider: **turn OFF click/open tracking** for auth
mail — tracking rewrites `{{ .ConfirmationURL }}` and breaks the
links (Supabase docs). Auth mail must never carry marketing content.

## Founder setup steps (exact, ~30–45 min + DNS wait)

Do these in order. Nothing secret goes into the repo, chat, or the
app — SMTP password/API key lives only in the provider + Supabase
dashboard fields.

### 1. Domain + provider account
1. Buy/choose the domain (decision 1) at any registrar; make sure
   you can edit its DNS records.
2. Create the provider account (decision 3) with your own email.
3. In the provider, **Add domain**: use the sending subdomain
   `auth.<domain>` if the provider allows subdomain sending
   (Resend does; otherwise add `<domain>` and still send from
   `no-reply@auth.<domain>` only if the provider verifies that
   subdomain — follow exactly what its dashboard shows).
   Pick the EU region if offered.

### 2. DNS records (SPF, DKIM, DMARC)
The provider shows the exact records — **copy-paste, never retype**.
Shape of what you will add at your DNS host (values are
provider-generated; examples for Resend):

| Type | Host/name | Value | Purpose |
|---|---|---|---|
| TXT | `resend._domainkey` (on the sending domain) | `p=<long public key>` from provider | **DKIM** — signs every email; receivers verify against this key. |
| MX | `send` (return-path subdomain) | `10 feedback-smtp.<region>.amazonses.com` (Resend example) | Bounce handling for the envelope sender. |
| TXT | `send` | `v=spf1 include:amazonses.com ~all` (Resend example) | **SPF** — declares who may send for that subdomain. |
| TXT | `_dmarc` (on the root domain) | `v=DMARC1; p=none; rua=mailto:dmarc@<domain>` | **DMARC** — start monitoring-only (`p=none`), tighten later (below). |

Rules that prevent the classic breakages:
- **One SPF TXT record per hostname.** If a hostname already has
  `v=spf1 …`, merge the new `include:` into it — never add a second.
  (With Resend the SPF sits on `send.`, so the root SPF for your
  normal mailbox stays untouched.)
- Some DNS hosts append the domain automatically: enter `send`,
  `resend._domainkey`, `_dmarc` as names, not full hostnames, if
  the host shows the domain suffix separately.
- If DNS is on Cloudflare, these records must be **DNS only**
  (grey cloud), never proxied.
- Click **Verify** in the provider. Usually ~15 minutes, can take
  up to 72 hours. Do not continue until DKIM + SPF show verified.
- DMARC tightening path: `p=none` for the first 1–2 weeks while
  checking reports → `p=quarantine; pct=25` → raise `pct` →
  `p=reject`. Only tighten once reports show your own mail passing
  SPF/DKIM alignment. Add `adkim=s; aspf=s` only if you understand
  strict alignment — relaxed (default) is right for subdomain
  sending.

### 3. SMTP credentials in the provider
- Resend: **API Keys → Create API key**, permission **Sending
  access** (not Full access), restricted to the Chance domain if
  offered. Copy it once into Supabase in the next step; treat it
  like a password. (It becomes the SMTP password, username
  `resend`.)
- Other providers: create SMTP credentials / server token the same
  way — least privilege, one credential dedicated to Supabase Auth.

### 4. Supabase custom SMTP
1. Supabase Dashboard → your project → **Authentication → Emails →
   SMTP Settings** (labels may read Authentication → Settings →
   SMTP).
2. Turn on **Enable Custom SMTP** and fill in:
   - Sender email: `no-reply@auth.<domain>` (decision 2)
   - Sender name: `Chance`
   - Host / Port / Username / Password: from step 3
     (Resend: `smtp.resend.com` / `465` / `resend` / API key).
3. Save. Enabling via the Dashboard raises the email rate limit
   from 2/hour to **30/hour** automatically.

### 5. Rate limits
1. **Authentication → Rate Limits**: set *emails sent per hour* to
   match the beta, not the provider maximum. Suggestion: **100/hour**
   for a 20–50 person Warsaw beta (Resend free allows 100/day, so
   the provider is the real cap; raise both together later).
   The hourly cap is project-wide across all auth email types.
2. Per-user spacing stays: Supabase waits **60 seconds** before
   sending the same user another confirmation/reset/magic-link
   email. That is the "wait a minute and try again" case — the app
   already surfaces Supabase's error message.
3. Watch for `over_email_send_rate_limit` (HTTP 429) in testing —
   it means the hourly cap, not a broken template.

### 6. Paste the templates
1. **Authentication → Emails → Templates**. For each of the five:
   open the matching template, set the **Subject** from the table
   above, replace the body with the file contents from
   `email-templates/` (everything below the top HTML comment).
2. Save each one. Do not let the editor rewrite
   `{{ .ConfirmationURL }}` — after saving, reopen and confirm both
   occurrences (button + fallback link) are intact.
3. Also confirm **Authentication → Providers → Email → Confirm
   email** is ON (otherwise sign-up sends no confirmation at all),
   and **Authentication → URL Configuration**: Site URL =
   `https://sarkorbekshamshiddinov.github.io/Chance2/v2/` (already
   correct per project history) and Redirect URLs include
   `https://sarkorbekshamshiddinov.github.io/Chance2/**`. When the
   app moves to the real domain, update Site URL + redirects and
   `emailRedirectTo` keeps working because the app passes its own
   current URL.

### 7. Optional later: Supabase custom auth domain
Auth links point at `<project-ref>.supabase.co`. A Supabase custom
domain (paid add-on) would make links `auth.<domain>` too and help
deliverability. Not needed for beta; revisit before public launch.

## Test checklist (after setup, before inviting beta users)

Use fresh addresses you control (Gmail + one non-Gmail, e.g.
Outlook/iCloud), never a real user's.

- [ ] Sign up with a **non-team** address → confirmation arrives
      from `Chance <no-reply@auth.<domain>>`, not Supabase.
- [ ] Email renders: cream background, white card, terracotta pill
      button, readable on phone (Gmail app, Apple Mail) and desktop;
      dark-mode mail clients don't invert it into unreadability.
- [ ] Button link confirms and lands back on Chance v2 logged in /
      at registration; fallback copy-paste link also works (test
      with a second account — links are single-use).
- [ ] Reset password: request from login screen → email arrives →
      link opens Chance "New password" screen → save → log in with
      new password; old password rejected.
- [ ] Expired/reused link shows a sane path back (request a new
      one); second request within 60s shows the wait error, after
      60s succeeds.
- [ ] Check spam folder on Gmail/Outlook; open "Show original" /
      message headers: **SPF pass, DKIM pass, DMARC pass** with
      alignment to your domain.
- [ ] Provider dashboard shows the sends as delivered (not bounced/
      suppressed); no click-tracking rewrite on the link (hover URL
      still starts with the Supabase verify URL).
- [ ] Send 3–4 auth emails in a row (different addresses) — no
      rate-limit error at the new cap; confirm the cap value in
      Authentication → Rate Limits is what you set.
- [ ] Reply to the auth email: if From is `no-reply@`, confirm the
      bounce/ignore behaviour is acceptable; if `hello@`, confirm
      it lands in a monitored inbox.
- [ ] Magic link / email change / invite: only testable once those
      flows exist in the app (or via Dashboard → Authentication →
      Users → Invite for the invite template). Until then, visual
      check by pasting the HTML into any HTML preview.

## Fallback / if something breaks

- **Emails stop arriving after enabling SMTP:** check provider
  dashboard first (domain still verified? credential revoked?
  daily cap hit — Resend free = 100/day). Then Supabase
  Authentication → Logs for SMTP errors.
- **Emergency rollback:** turn **Enable Custom SMTP off** in
  Supabase. Auth email immediately returns to the built-in sender
  (2/hour, team addresses only) — sign-up confirmation for real
  users breaks, so treat rollback as a stopgap while fixing DNS/
  credentials, and pause beta invites during it.
- **Provider outage/account blocked:** Supabase's own advice is a
  standby SMTP service. For beta, the standby plan is: keep this
  doc + templates (provider-agnostic), create the second provider
  account only if needed, re-verify the same domain there (new
  DKIM/SPF records), swap the four SMTP fields. ~30 min.
- **Abuse (bot sign-ups burning quota/reputation):** do not turn
  off email confirmation under pressure (Supabase explicitly warns
  this enables account-takeover social engineering). Add CAPTCHA
  to Auth (Supabase supports hCaptcha/Turnstile) and/or lower the
  hourly cap temporarily.
- **Never** put the SMTP password/API key in `app.js`, GitHub, this
  repo, or chat. If it leaks: revoke it in the provider, create a
  new one, paste into Supabase SMTP settings — no app deploy needed.

## Decisions needed (summary for the founder)

1. Domain name to buy/use (none exists yet) — e.g. `chance.<tld>`.
2. From address: `no-reply@auth.<domain>` (recommended) vs a
   monitored `hello@<domain>`; sender name `Chance` assumed.
3. Provider: Resend free (recommended) vs Postmark/SES/other.
4. DMARC report inbox (`dmarc@<domain>` forwarding, or none).
5. Later, not now: magic-link / change-email UI in the app (the
   templates are ready), Supabase custom auth domain, hosted logo
   PNG in templates, security-notification templates.

Sources (checked 2026-12-25): Supabase docs — "Send emails with
custom SMTP" and "Email templates" (supabase.com/docs/guides/auth/);
provider limits/prices cross-checked against Resend/Postmark/SES
pricing summaries dated December 2026. Re-verify prices and
dashboard labels on setup day.
