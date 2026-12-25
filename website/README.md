# chance. — public website

Official public-facing website for Chance (Warsaw-first closed beta).
Isolated in `/website/`; repository root, `/v1/` and `/v2/` are untouched.

Live (after push): https://sarkorbekshamshiddinov.github.io/Chance2/website/

## Design tokens
Extracted from the real app (`v2/style.css`), not invented:
cream `#FFF9F2`, peach `#F6CDBD`, peach-soft `#F9DFD2`, terracotta `#C77E76`,
terra-deep `#9C4634`, button `#A94E38`, ink `#403832`, muted `#755C4F`,
cocoa dark `#2B1E17`. Logo: the app's exact heart-infinity mark (`assets/logo.svg`).
Phone screens in the hero are illustrative CSS mockups based on the real app —
no fake profiles, testimonials, counts or ratings anywhere.

## Languages
EN / PL / UZ / RU / UA, centralized dictionary (`assets/i18n.js`, 98 keys each,
completeness test-verified). Browser language is only the initial suggestion;
the selector choice persists and overrides it.

## Waitlist backend — ACTION REQUIRED
`supabase-022-waitlist.sql` is **prepared, NOT executed**. Until the founder
runs it in the Supabase SQL Editor, the form honestly shows
"waitlist is not open yet" (the RPC returns 404) and points to Instagram.
After SQL022 runs: signups go to `waitlist_signups` via the `join_waitlist`
RPC (security definer, no public SELECT, duplicate-email safe, honeypot +
validation client-side). Read signups in Supabase Dashboard → Table Editor.
Add Turnstile/hCaptcha via an Edge Function before public promotion if spam appears.

## Known blockers / unverified
- Legal: no Privacy Policy / Terms pages yet — footer deliberately does not
  link fake legal documents. Needed before beta invites (GDPR).
- Contact email: none verified yet (domain pending), so no email link.
- OG preview image is SVG; a 1200×630 PNG would preview better on socials.
- No real browser was available in the build environment: responsive layout,
  accessibility contrast (all AA, computed), anchors, i18n completeness and
  asset serving were test-verified statically/locally; visual screenshots and
  console checks on real devices remain for founder phone check.
- Canonical URL/sitemap use the GitHub Pages path; update when the
  chancedatingapp.pl domain is bought and connected.

## Files
- `index.html` — page (nav, hero, pillars, how, features, Warsaw, safety,
  waitlist, FAQ, footer)
- `assets/style.css` — Chance tokens, light + cocoa dark, responsive
  (320–1920px breakpoints), reduced-motion support
- `assets/i18n.js` — 5-language dictionary
- `assets/app.js` — language, mobile menu, reveal, waitlist form
- `assets/logo.svg` — exact Chance mark (favicon + brand)
- `robots.txt`, `sitemap.xml`
- `supabase-022-waitlist.sql` — waitlist backend, NOT executed
