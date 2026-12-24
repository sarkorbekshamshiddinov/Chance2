# Security Audit
Evidence: local source/SQL inspection, live index check, regression tests. No production schema dump, no destructive tests, no browser E2E.
Controls in SQL005: DOB select revoked + own RPC, verified update revoked, age trigger, like eligibility/block trigger, message block policy, group RPC/capacity/admin protections, anon execute revoked.
Risks: verified insert self-grant (SQL006 prepared), public photo bucket, report queue absent, auth-row deletion absent, CDN supply chain mitigated by exact pin but no SRI/self-host, actual RLS unverified against production.
Never claim fully secure. Next: schema dump diff, two-account authorization tests, moderation roles, privacy/GDPR review.

Stage 12 (SQL018, prepared not run): user_roles has no authenticated grants/policies (dashboard/service assignment only), moderator RPCs re-check role + hierarchy in Postgres, moderation_actions append-only, one appeal per action, account status enforced across Discover/Likes/Groups/messages/profile/photos, evidence limited (no email/DOB/audio). Verify after run with two-account authorization tests: non-admin queue RPC denied, self-assign denied, suspended direct API denied.
