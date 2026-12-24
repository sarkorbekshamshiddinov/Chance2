# Verification provider research — Stage 9 (2026-12-24)

No signup, no purchase made. Prices checked 2026-12-24; recheck before budget.

Chance need: 1:1 comparison live photo vs main profile photo + liveness.
Not government-ID KYC. Badge must mean only "live photo matched main photo".

| Provider | Fit | Published cost | EU/privacy notes | Risk |
|---|---|---|---|---|
| AWS Rekognition | CompareFaces 1:1 + Face Liveness separate | CompareFaces $0.0012/image EU Frankfurt first tier ($1.20/1k); Liveness $0.015/check where offered (not Frankfurt per pricing summary) | EU regions exist; biometric notice/consent duties on Chance; no stored collection needed for CompareFaces | Cheapest, but build server flow, thresholds, human review, liveness region check |
| Azure AI Face | Liveness + Verification combined | $15.50/1k liveness+verification; standard $1/1k transactions | EU regions; consent/deletion duties on Chance | Verification/liveness Limited Access: Microsoft approval, managed customer, not free tier — approval risk for small app |
| Veriff | Full ID document + selfie liveness (more than Chance needs) | Self-Serve Essential $0.80/verification, $49/mo minimum; Plus $1.39/$99 | Estonian/EU company, GDPR + SOC2 + ISO27001 claims; retention 3–6 months by plan, confirm EU residency/DPA | Strong trust, but ID document is heavier friction/privacy than dating photo badge; monthly minimum |
| Onfido / Entrust | Full IDV enterprise | Quote only; third-party/G-Cloud estimates roughly £0.64 biometric, £1.39 document at 10k volume | EU residency options reported; confirm DPA, reviewer locations, retention (default long retention reported) | Enterprise sales/minimums, overkill now |

Sources: Veriff pricing page; Microsoft Azure Face pricing page; AWS
Rekognition pricing summaries read 2026-12-24; Onfido/Entrust third-party
pricing summaries (official price quote-only).

## Recommendation

1. Now (beta): manual/admin review queue already built in Stage 9
   (private live photo, pending status, service-only decision, delete after
   decision). Zero provider cost, honest badge, learn real volume/abuse.
2. First automation: AWS Rekognition CompareFaces in an EU region from a
   trusted server (never browser keys), similarity threshold + human review
   for borderline, delete live photo after decision, store only result.
   Add Face Liveness only if region/consent/DPA checks pass; pose prompt
   alone is not certified liveness.
3. Only if Chance later needs age/identity assurance: Veriff Essential
   trial/quote. Do not collect ID documents just for a photo badge.
4. Before any provider: GDPR Article 9 biometric assessment/DPIA, explicit
   consent text, retention schedule, DPA + EU residency confirmation,
   appeal/human-review path, bias/error testing across skin tones/age.

Never claim "identity verified" from photo match alone. UI wording stays
"Verified photo".
