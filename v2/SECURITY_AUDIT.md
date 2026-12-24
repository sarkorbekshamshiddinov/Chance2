# Security Audit
Evidence: local source/SQL inspection, live index check, regression tests. No production schema dump, no destructive tests, no browser E2E.
Controls in SQL005: DOB select revoked + own RPC, verified update revoked, age trigger, like eligibility/block trigger, message block policy, group RPC/capacity/admin protections, anon execute revoked.
Risks: verified insert self-grant (SQL006 prepared), public photo bucket, report queue absent, auth-row deletion absent, CDN supply chain mitigated by exact pin but no SRI/self-host, actual RLS unverified against production.
Never claim fully secure. Next: schema dump diff, two-account authorization tests, moderation roles, privacy/GDPR review.
