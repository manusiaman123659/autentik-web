# K1 — MIKA Careers application URL hotfix

## Preflight and isolation

- Company base: `2ddbfed431e6f85c2226eea83115239aa21cec60`.
- Personal main inspected: `9c98a5085c83dc379a5c62dde2c6574b6730f82a`.
- Both committed versions restrict the shared application URL policy to Tekna. The reported development acceptance is not present in either committed policy.
- The hotfix is based directly on company main, with no personal-origin, Auth, Contact, FIRST, checkout, lifecycle, migration, environment, or workflow changes.
- The CMS save action writes `site_settings`, key `recruitment`, value `{ "url": "..." }`. The CMS reader loads it unchanged; the public reader revalidates it through the shared URL policy. Existing baseline RLS permits public reads of this key and content-manager writes.
- The production row was not queried. Its current Tekna value is user-reported; repository schema cannot prove the live value.

## Minimal fix

Add the exact HTTPS origin `https://career.mikacares.co.id` alongside the existing `https://recruitment.tekna.id` allowlist. Update the CMS placeholder and validation/help copy accordingly.

The same policy is used by API DTOs, CMS validation, and public setting reads. Job-specific valid API `apply_url` still wins over the CMS fallback. Invalid API URL → valid CMS URL → `/contact`. No API URL is rewritten and no automatic server redirect is introduced. Other origins, lookalikes, non-default ports, credentials, non-HTTPS schemes, relative URLs and malformed inputs remain rejected.

## Development/test QA

- `node scripts/verify-aka-careers.cjs`: 155 scenarios passed. Actual source modules with synthetic transport/storage; includes CMS save/reload/public read, unauthorized and invalid writes, both trusted origins, unsafe schemes/credentials/lookalikes, malformed URL normalization, API priority and fallback.
- `node scripts/verify-careers-i18n.cjs`: 13 scenarios / 215 assertions passed across ID/EN/ZH-CN.
- `node scripts/verify-aka-careers-ui.cjs`: 25 responsive/browser scenarios passed using real built CSS/components and synthetic upstream transport.
- `node scripts/check-contact-display-hotfix.cjs`: 50 checks passed.
- `node scripts/verify-public-i18n-company.cjs --unit`: 1,049 company/FIRST rendering checks passed (run with the reviewed hotfix staged; this legacy verifier's protected-file guard only inspects unstaged changes). The full staged/base diff is reviewed separately.
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `git diff --check`.
- Production build uses only synthetic `.invalid` public configuration. Initial build hit Windows paging-file/SWC limits; retry with `CIRCLE_NODE_TOTAL=2` uses one worker without changing source/config files and passes.

These tests do not establish live CMS RLS permissions, live persistence, or the redirect behavior of externally operated sites. No hosted database or environment changes were made.

## Production handoff — after approval and deployment only

A code deploy does **not** update the stored `site_settings` URL. No seed/backfill/migration is included.

1. An authorized content operator opens **Admin → Karir → Pengaturan Lamaran** and verifies the current URL.
2. If required, set `https://career.mikacares.co.id/` through the CMS and save.
3. Reload the CMS page to verify persistence.
4. On public Careers listing and a job without a valid API `apply_url`, verify the fallback CTA uses the saved MIKA URL. Check ID, EN and ZH-CN.
5. On a job with a valid API `apply_url`, verify that exact job-specific URL remains prioritized, including existing Tekna URLs.
6. Follow the link manually and verify the destination/redirect chain stays on the intended trusted recruitment service. URL validation cannot control future redirects implemented by an external site.

If needed, restore the previous trusted URL through the CMS. A code rollback alone will not restore the setting; rolling back to the single-origin policy would reject a stored MIKA URL publicly. Record the prior setting before any operational change.

## Release boundary

Draft PR only. No merge, deploy, production/hosted database mutation, main-branch push, force push, or PR #5/#6 modification is part of K1. Keep the isolated D: worktree for review.
