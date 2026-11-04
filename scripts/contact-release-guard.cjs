/* eslint-disable @typescript-eslint/no-require-imports -- Pure shared validators; GitHub production execution is permanently retired here. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const MODES = ['security', 'contact-a', 'contact-b'];
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function need(ok, code) { if (!ok) { const error = new Error(code); error.releaseCode = code; throw error; } }
// Historical context/protection validators remain testable; neither grants manual authorization.
function context(e) {
  need(e.GITHUB_REPOSITORY === 'Magang-Tekan/Autentik-Company-Profile-V2', 'REPOSITORY');
  need(e.GITHUB_REF === 'refs/heads/main' && e.GITHUB_EVENT_NAME === 'workflow_dispatch', 'REF_EVENT');
  need(MODES.includes(e.RELEASE_MODE), 'MODE');
  need([undefined, 'false', 'true'].includes(e.RELEASE_DEPLOYMENT_RETRY), 'RETRY_FLAG');
  need(e.RELEASE_DEPLOYMENT_RETRY !== 'true' || e.RELEASE_MODE === 'contact-b', 'RETRY_MODE');
  need(/^[0-9a-f]{40}$/.test(e.RELEASE_SHA || '') && e.RELEASE_SHA === e.GITHUB_SHA, 'SOURCE_SHA');
}
function protection(environment, branches) {
  const review = environment.protection_rules?.find(r => r.type === 'required_reviewers');
  need(review?.prevent_self_review === true && review.reviewers?.length > 0, 'ENV_REVIEWERS');
  need(environment.can_admins_bypass === false, 'ENV_BYPASS');
  need(environment.deployment_branch_policy?.custom_branch_policies === true && environment.deployment_branch_policy?.protected_branches === false, 'ENV_BRANCH_POLICY');
  need(branches.branch_policies?.length === 1 && branches.branch_policies[0].name === 'main' && branches.branch_policies[0].type === 'branch', 'ENV_BRANCHES');
}
function inventory(manifest, mode, ledger, after = false) {
  need(MODES.includes(mode) && Array.isArray(ledger) && ledger.every(v => /^\d{14}$/.test(v)) && new Set(ledger).size === ledger.length, 'LEDGER_FORMAT');
  need(JSON.stringify(ledger) === JSON.stringify(manifest.releases[mode][after ? 'expectedLedgerAfter' : 'expectedLedgerBefore']), 'LEDGER');
}
function dryRun(stdout, stderr, files) {
  need(stdout.replaceAll('\r\n', '\n') === 'Finished supabase db push.\n', 'CLI_STDOUT');
  const expected = ['DRY RUN: migrations will *not* be pushed to the database.', 'Connecting to remote database...', 'Would push these migrations:', ...files.map(f => ' • ' + f), ''].join('\n');
  need(stderr.replaceAll('\r\n', '\n') === expected, 'CLI_PENDING_OUTPUT');
}
function applyOutput(stdout, stderr, files) {
  need(stdout.replaceAll('\r\n', '\n') === 'Finished supabase db push.\n', 'CLI_APPLY_STDOUT');
  const expected = ['Connecting to remote database...', 'Do you want to push these migrations to the remote database?', ...files.map(f => ' • ' + f), ' [Y/n] y', ...files.map(f => 'Applying migration ' + f + '...'), ''].join('\n');
  need(stderr.replaceAll('\r\n', '\n') === expected, 'CLI_APPLY_OUTPUT');
}
function versionOutput(stdout, stderr) { need(stdout.replaceAll('\r\n', '\n') === '2.122.0\n' && stderr === '', 'CLI_VERSION'); }
function receipt(r, e, m, observed) {
  need(r?.schemaVersion === 1 && r.committed === true, 'OPERATOR_CHECKPOINT');
  need(r.targetProject === e.SUPABASE_PROJECT_ID && r.releaseSha === e.RELEASE_SHA && r.manifestSha256 === e.RELEASE_MANIFEST_SHA256, 'RECEIPT_BINDING');
  need(r.operatorSha256 === m.operatorCheckpoint.entrypoint.sha256 && r.enforceSha256 === m.operatorCheckpoint.include.sha256, 'RECEIPT_SQL');
  need(r.catalogSha256 === m.catalogSha256 && r.catalogSha256 === observed.catalogSha256 && r.archiveSha256 === observed.archiveSha256 && r.archiveId === observed.archiveId, 'RECEIPT_STATE');
  need(/^[0-9a-f]{64}$/.test(r.archiveSha256 || '') && /^sha256:[0-9a-f]{64}$/.test(r.imageId || ''), 'RECEIPT_DIGEST');
  need(['approvalRef', 'operatorRunId', 'approvedBy'].every(k => typeof r[k] === 'string' && r[k].trim().length > 0 && r[k].length <= 200), 'RECEIPT_APPROVAL');
}
function encryptReceipt(value, key) {
  need(Buffer.from(key || '', 'base64').length === 32, 'RECEIPT_ENCRYPTION_KEY');
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  cipher.setAAD(Buffer.from(value.releaseSha + value.manifestSha256));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return { version: 1, releaseSha: value.releaseSha, manifestSha256: value.manifestSha256, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
}
function decryptReceipt(value, key) {
  need(value.version === 1 && Buffer.from(key || '', 'base64').length === 32, 'RECEIPT_ENCRYPTION_KEY');
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), Buffer.from(value.iv, 'base64'));
  decipher.setAAD(Buffer.from(value.releaseSha + value.manifestSha256)); decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
}
function historicalArtifact(spec, raw) {
  need(spec.materialization === 'CRLF_TO_LF' && /^[0-9a-f]{64}$/.test(spec.rawGitSha256 || ''), 'HISTORICAL_ENCODING');
  need(hash(raw) === spec.rawGitSha256, 'HISTORICAL_RAW_HASH');
  const canonical = Buffer.from(raw.toString('utf8').replaceAll('\r\n', '\n'), 'utf8');
  need(!canonical.includes(13) && !canonical.subarray(0, 3).equals(Buffer.from([239, 187, 191])) && hash(canonical) === spec.sha256, 'HISTORICAL_CANONICAL_HASH');
  return canonical;
}
function bundle(m, mode, directory, sourceRoot = ROOT) {
  need(!fs.existsSync(directory) && MODES.includes(mode), 'BUNDLE_ALREADY_EXISTS_OR_MODE');
  const migrations = [...m.historicalPrerequisites.map(h => ({ source: h.path, releasePath: h.path, sha256: h.sha256 })), ...MODES.slice(0, MODES.indexOf(mode) + 1).flatMap(id => m.releases[id].migrations)];
  fs.mkdirSync(path.join(directory, 'supabase/migrations'), { recursive: true });
  fs.writeFileSync(path.join(directory, 'supabase/config.toml'), 'project_id = "aka-controlled-release"\n[db]\nmajor_version = 17\n[db.seed]\nenabled = false\nsql_paths = []\n');
  for (const file of migrations) { const bytes = fs.readFileSync(path.join(sourceRoot, file.source)); need(hash(bytes) === file.sha256, 'BUNDLE_HASH'); fs.writeFileSync(path.join(directory, file.releasePath), bytes); }
  return migrations;
}
function verifyBundle(m, mode, directory) {
  const migrations = [...m.historicalPrerequisites.map(h => ({ source: h.path, releasePath: h.path, sha256: h.sha256 })), ...MODES.slice(0, MODES.indexOf(mode) + 1).flatMap(id => m.releases[id].migrations)];
  need(JSON.stringify(fs.readdirSync(path.join(directory, 'supabase/migrations')).sort()) === JSON.stringify(migrations.map(f => path.basename(f.releasePath)).sort()), 'BUNDLE_INVENTORY');
  for (const file of migrations) need(hash(fs.readFileSync(path.join(directory, file.releasePath))) === file.sha256, 'BUNDLE_CHANGED');
}
function postconditions(mode, sql, sourceRoot = ROOT) {
  if (mode === 'security') {
    const guards = fs.readFileSync(path.join(sourceRoot, 'docs/sql/staged-migrations/20261029013309_revoke_application_truncate.sql'), 'utf8').match(/DO \$\$[\s\S]*?\$\$;/g);
    need(guards?.length === 2, 'SECURITY_GUARD_CONTRACT'); need(sql(guards.join('\n') + "\nSELECT 'security_valid';") === 'security_valid', 'SECURITY_POSTCHECK');
  }
  if (mode === 'contact-a') need(sql("SELECT to_regprocedure('public.save_company_whatsapp_contacts_v2(integer,timestamp with time zone,jsonb)') IS NOT NULL AND to_regnamespace('company_contact_private') IS NOT NULL AND NOT EXISTS(SELECT FROM public.site_settings WHERE key IN ('whatsapp_archive','company_contact_legacy_archive')) AND NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.site_settings'::regclass AND polname='company_contact_public_select');") === 't', 'ADDITIVE_POSTCHECK');
}
function execute() { need(false, 'GITHUB_PRODUCTION_EXECUTION_RETIRED_USE_EXTERNAL_SIGNED_RUNTIME'); }
module.exports = { context, protection, inventory, dryRun, applyOutput, versionOutput, receipt, encryptReceipt, decryptReceipt, historicalArtifact, bundle, verifyBundle, postconditions, hash, execute };
if (require.main === module) { console.error('STOP: production Actions are retired. Use the independently installed external signed runtime.'); process.exitCode = 1; }
