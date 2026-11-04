/* eslint-disable @typescript-eslint/no-require-imports -- Trusted external operator runtime; NEVER execute repository code with production credentials. */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const core = require('./contact-release-guard.cjs');
const REPOSITORY = 'Magang-Tekan/Autentik-Company-Profile-V2';
const ACTIONS = ['retire-ci', 'security', 'contact-a', 'operator', 'contact-b', 'deploy-retry'];
function need(value, code) { if (!value) throw new Error(code); }
function workflowPolicy(p) {
  const c = p.ciPolicy;
  need(c?.schemaVersion === 1 && c.strategy === 'individual-workflows' && Array.isArray(c.retiredWorkflows) && c.retiredWorkflows.length > 0 && Array.isArray(c.approvedNonProductionWorkflows), 'CI_POLICY');
  const all = [...c.retiredWorkflows, ...c.approvedNonProductionWorkflows];
  need(all.every(w => Number.isSafeInteger(w.id) && w.id > 0 && /^\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml$/.test(w.path)) && new Set(all.map(w => w.id)).size === all.length && new Set(all.map(w => w.path)).size === all.length, 'CI_POLICY_IDENTITIES');
  need(c.approvedNonProductionWorkflows.every(w => /^[0-9a-f]{64}$/.test(w.sha256 || '') && typeof w.reviewRef === 'string' && w.reviewRef.trim()), 'CI_POLICY_REVIEW');
  return c;
}
function workflowPolicyHash(p) { workflowPolicy(p); return core.hash(Buffer.from(require('./manual-release-bootstrap.cjs').canonical(p.ciPolicy))); }
function auditedCiDefinition(text, w) {
  need(core.hash(Buffer.from(text)) === w.sha256, 'CI_WORKFLOW_SOURCE_HASH');
  // Conservative supported subset. Reusable/local/dynamic workflows must be retired or reviewed in a separate scope.
  const capabilities = text.replace(/\$\{\{\s*secrets\.(NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|NEXT_PUBLIC_SITE_URL|NEXT_PUBLIC_MIDTRANS_CLIENT_KEY)\s*\}\}/g, 'PUBLIC_BUILD_CONFIG');
  need(!/\bsecrets\b|environment\s*:|self-hosted|id-token\s*:|\bwrite\b|workflow_call|workflow_run|repository_dispatch|\.github\/workflows\/|\$\{\{\s*(?:vars|inputs|github\.event)\b/i.test(capabilities), 'CI_WORKFLOW_CAPABILITY');
  need(/permissions:\s*\{\s*\}|permissions:\s*\n\s+contents:\s*read\b/.test(text), 'CI_WORKFLOW_PERMISSIONS');
  const uses = [...text.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)\s*(?:#.*)?$/gm)];
  need(uses.length === (text.match(/\buses\s*:/g) || []).length && uses.every(x => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.\/-]+@[0-9a-f]{40}$/.test(x[1])), 'CI_WORKFLOW_DEPENDENCIES');
}
function workflowInventory(workflows, p, requireRetired = true) {
  const c = workflowPolicy(p); need(Array.isArray(workflows), 'CI_WORKFLOW_INVENTORY');
  const expected = [...c.retiredWorkflows, ...c.approvedNonProductionWorkflows];
  need(workflows.length === expected.length && new Set(workflows.map(w => w.id)).size === workflows.length, 'CI_UNCLASSIFIED_WORKFLOW');
  for (const e of expected) {
    const w = workflows.find(x => x.id === e.id); need(w && w.path === e.path, 'CI_WORKFLOW_IDENTITY_DRIFT');
    if (c.retiredWorkflows.some(x => x.id === e.id)) need(!requireRetired || w.state === 'disabled_manually', 'CI_PRODUCTION_WORKFLOW_ENABLED');
    else need(['active', 'disabled_manually'].includes(w.state) && w.definitionVerified === true, 'CI_UNREVIEWED_WORKFLOW');
  }
}
function retirementPlan(found, active, p) {
  workflowInventory(found, p, false); const c = workflowPolicy(p);
  need(Array.isArray(active) && active.every(r => Number.isSafeInteger(r.id) && r.id > 0 && [...c.retiredWorkflows, ...c.approvedNonProductionWorkflows].some(w => w.id === r.workflow_id)), 'CI_UNCLASSIFIED_ACTIVE_RUN');
  return { disableWorkflowIds: c.retiredWorkflows.map(w => w.id), cancelRunIds: active.filter(r => c.retiredWorkflows.some(w => w.id === r.workflow_id)).map(r => r.id) };
}
function authorize(a, p, now = Date.now()) {
  need(a.schemaVersion === 1 && a.kind === 'aka-manual-release' && ACTIONS.includes(a.action), 'AUTH_KIND');
  need(a.repository === REPOSITORY && a.repository === p.repository && a.operatorId === p.operatorId && a.machineId === p.machineId && a.projectId === p.projectId && a.credentialEpoch === p.credentialEpoch, 'AUTH_TARGET');
  need(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a.id || '') && /^[0-9a-f]{40}$/.test(a.sourceSha || '') && /^[0-9a-f]{64}$/.test(a.manifestSha256 || ''), 'AUTH_ID_HASH');
  const issued = Date.parse(a.issuedAt), start = Date.parse(a.notBefore), end = Date.parse(a.expiresAt);
  need(Number.isFinite(issued) && issued <= start && start <= now && now < end && end - issued <= Math.min(p.maxAuthorizationSeconds || 3600, 7200) * 1000, 'AUTH_TIME');
  need(a.approvalRef && typeof a.approvalRef === 'string' && a.approvalRef.length <= 200, 'AUTH_APPROVAL');
  need(a.ciPolicySha256 === workflowPolicyHash(p), 'AUTH_CI_POLICY');
  if (['contact-b', 'deploy-retry', 'operator'].includes(a.action)) need(/^sha256:[0-9a-f]{64}$/.test(a.imageId || '') && /^[0-9a-f]{64}$/.test(a.operatorInputSha256 || ''), 'AUTH_IMAGE_INPUT');
}
function retirement(attestation, p, now = Date.now()) {
  need(attestation.kind === 'aka-ci-retirement' && attestation.schemaVersion === 2 && attestation.repository === REPOSITORY && attestation.projectId === p.projectId && attestation.credentialEpoch === p.credentialEpoch && attestation.ciPolicySha256 === workflowPolicyHash(p), 'RETIREMENT_TARGET');
  need(attestation.ciPrivilegedCredentialsRevoked === true && attestation.operatorCredentialsUnavailableToActions === true && attestation.otherDeployPathsRetired === true && attestation.evidenceRef, 'CREDENTIAL_REVOCATION');
  need(attestation.historicalRunsDrained === true && attestation.reusableWorkflowProductionAccessRevoked === true && attestation.oidcProductionTrustRevoked === true && attestation.productionRunnerAccessRevoked === true, 'ALTERNATE_PATH_RETIREMENT');
  need(Date.parse(attestation.retiredAt) <= now && now < Date.parse(attestation.expiresAt), 'RETIREMENT_TIME');
}
function ciRetired(snapshot, p) {
  need(typeof snapshot.enabled === 'boolean' && Array.isArray(snapshot.activeRuns) && snapshot.activeRuns.length === 0, 'CI_RUNS_NOT_DRAINED');
  workflowInventory(snapshot.workflows, p);
  const publicNames = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_MIDTRANS_CLIENT_KEY'];
  need(Array.isArray(snapshot.secrets) && snapshot.secrets.every(s => publicNames.includes(s.name) && (p.permittedNonPrivilegedCiSecrets || []).includes(s.name)), 'CI_SECRET_STILL_AVAILABLE');
  need(Array.isArray(snapshot.variables) && snapshot.variables.every(v => publicNames.includes(v.name) && (p.permittedNonPrivilegedCiVariables || []).includes(v.name)), 'CI_VARIABLE_NOT_REVIEWED');
  need(Array.isArray(snapshot.runners) && snapshot.runners.length === 0, 'CI_RUNNER_ACCESS');
  need(Array.isArray(snapshot.hooks) && snapshot.hooks.every(h => h.active === false), 'CI_EXTERNAL_HOOK');
  need(Array.isArray(snapshot.deployKeys) && snapshot.deployKeys.every(k => k.read_only === true && (p.permittedReadOnlyDeployKeyIds || []).includes(k.id)), 'CI_DEPLOY_KEY');
}
function backup(a, p, helpers, now = Date.now()) {
  need(a.backup && a.backup.projectId === p.projectId && a.backup.restoreTestRef && /^[0-9a-f]{64}$/.test(a.backup.sha256 || ''), 'BACKUP_APPROVAL');
  need(path.isAbsolute(a.backup.file) && helpers.inside(p.backupRoot, a.backup.file) && helpers.digest(a.backup.file) === a.backup.sha256, 'BACKUP_HASH');
  need(Date.parse(a.backup.takenAt) <= now && now - Date.parse(a.backup.takenAt) <= (p.maxBackupAgeSeconds || 86400) * 1000, 'BACKUP_STALE');
}
function reserve(directory, a, authHash) {
  const file = path.join(directory, a.id + '.jsonl'); const fd = fs.openSync(file, 'wx', 0o600);
  fs.writeFileSync(fd, JSON.stringify({ id: a.id, action: a.action, authorizationSha256: authHash, sourceSha: a.sourceSha, state: 'RESERVED', time: new Date().toISOString() }) + '\n'); fs.fsyncSync(fd); fs.closeSync(fd);
  return state => { const out = fs.openSync(file, 'a', 0o600); fs.writeFileSync(out, JSON.stringify({ id: a.id, action: a.action, authorizationSha256: authHash, sourceSha: a.sourceSha, state, time: new Date().toISOString() }) + '\n'); fs.fsyncSync(out); fs.closeSync(out); };
}
function plan(a, m) {
  if (a.action === 'retire-ci') return { migration: false, operator: false, deploy: false };
  if (a.action === 'operator') return { migration: false, operator: true, deploy: false, ledger: m.releases['contact-b'].expectedLedgerBefore };
  if (a.action === 'deploy-retry') return { migration: false, operator: false, deploy: true, ledger: m.releases['contact-b'].expectedLedgerAfter };
  const r = m.releases[a.action]; need(r, 'RELEASE_PLAN');
  return { migration: true, operator: false, deploy: r.deployApplication, ledger: r.expectedLedgerBefore, after: r.expectedLedgerAfter };
}
function exec(p, tool, args, options = {}) {
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, TMP: process.env.TMP, TEMP: process.env.TEMP, NO_COLOR: '1', TERM: 'dumb', ...options.env };
  const r = spawnSync(p.tools[tool].path, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options, env });
  need(r.status === 0 && !r.error, 'TOOL_FAILED'); return r;
}
function github(p, c, endpoint, method = 'GET', input) {
  if (method !== 'GET') need((method === 'PUT' && /^repos\/Magang-Tekan\/Autentik-Company-Profile-V2\/actions\/workflows\/[0-9]+\/disable$/.test(endpoint)) || (method === 'POST' && /^repos\/Magang-Tekan\/Autentik-Company-Profile-V2\/actions\/runs\/[0-9]+\/cancel$/.test(endpoint)), 'CI_MUTATION_NOT_ALLOWED');
  const args = ['api', '--hostname', 'github.com', '--method', method];
  if (method === 'GET') args.push('--paginate', '--slurp');
  if (input) args.push('--input', '-'); args.push(endpoint);
  const out = exec(p, 'gh', args, { env: { GH_TOKEN: c.githubToken, GH_PROMPT_DISABLED: '1' }, input: input ? JSON.stringify(input) : undefined }).stdout;
  return out.trim() ? JSON.parse(out) : null;
}
function pages(p, c, endpoint) { const out = github(p, c, endpoint); need(Array.isArray(out) && out.length > 0, 'GITHUB_SCHEMA'); return out; }
function collection(p, c, endpoint, property) {
  const out = pages(p, c, endpoint); const values = out.flatMap(page => { need(Number.isInteger(page.total_count) && Array.isArray(page[property]), 'GITHUB_COLLECTION'); return page[property]; });
  need(out.every(page => page.total_count === values.length), 'GITHUB_PAGINATION'); return values;
}
function arrayCollection(p, c, endpoint) { const out = pages(p, c, endpoint); need(out.every(Array.isArray), 'GITHUB_ARRAY'); return out.flat(); }
function workflows(p, c) {
  const found = collection(p, c, 'repos/' + REPOSITORY + '/actions/workflows?per_page=100', 'workflows');
  const policy = workflowPolicy(p);
  for (const w of found) {
    const approved = policy.approvedNonProductionWorkflows.find(x => x.id === w.id);
    if (approved) {
      const data = pages(p, c, 'repos/' + REPOSITORY + '/contents/' + approved.path + '?ref=' + encodeURIComponent(p.ciPolicy.defaultBranch || 'main'));
      need(data.length === 1 && data[0].encoding === 'base64' && typeof data[0].content === 'string', 'CI_SOURCE_UNAVAILABLE');
      auditedCiDefinition(Buffer.from(data[0].content, 'base64').toString('utf8'), approved); w.definitionVerified = true;
    }
  }
  return found;
}
function runs(p, c) {
  return ['queued', 'in_progress', 'waiting', 'requested', 'pending'].flatMap(status => collection(p, c, 'repos/' + REPOSITORY + '/actions/runs?status=' + status + '&per_page=100', 'workflow_runs'));
}
function ciSnapshot(p, c) {
  const prefix = 'repos/' + REPOSITORY; const permissions = pages(p, c, prefix + '/actions/permissions'); need(permissions.length === 1 && typeof permissions[0].enabled === 'boolean', 'ACTIONS_SCHEMA');
  const repo = pages(p, c, prefix); need(repo.length === 1 && repo[0].default_branch === (p.ciPolicy.defaultBranch || 'main'), 'CI_DEFAULT_BRANCH_DRIFT');
  const secrets = collection(p, c, prefix + '/actions/secrets?per_page=100', 'secrets');
  secrets.push(...collection(p, c, prefix + '/actions/organization-secrets?per_page=100', 'secrets'));
  const variables = collection(p, c, prefix + '/actions/variables?per_page=100', 'variables');
  variables.push(...collection(p, c, prefix + '/actions/organization-variables?per_page=100', 'variables'));
  for (const environment of collection(p, c, prefix + '/environments?per_page=100', 'environments')) {
    const ep = prefix + '/environments/' + encodeURIComponent(environment.name);
    secrets.push(...collection(p, c, ep + '/secrets?per_page=100', 'secrets')); variables.push(...collection(p, c, ep + '/variables?per_page=100', 'variables'));
  }
  return { enabled: permissions[0].enabled, activeRuns: runs(p, c), workflows: workflows(p, c), secrets, variables,
    runners: collection(p, c, prefix + '/actions/runners?per_page=100', 'runners'),
    hooks: arrayCollection(p, c, prefix + '/hooks?per_page=100'), deployKeys: arrayCollection(p, c, prefix + '/keys?per_page=100') };
}
function db(p, c, readOnly = true, input) {
  const url = new URL(c.databaseUrl || 'invalid:');
  need(/^[a-z0-9]{20}$/.test(p.projectId) && ['postgres:', 'postgresql:'].includes(url.protocol) && !!url.password && url.searchParams.get('sslmode') === 'verify-full', 'DATABASE_TLS');
  need((url.hostname === 'db.' + p.projectId + '.supabase.co' && url.username === 'postgres') || (url.hostname.endsWith('.pooler.supabase.com') && url.username === 'postgres.' + p.projectId && url.port === '5432'), 'DATABASE_TARGET');
  return sql => exec(p, 'psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1'], { env: { PGDATABASE: c.databaseUrl }, input: readOnly ? "BEGIN READ ONLY; SET LOCAL search_path='';\n" + sql + '\nROLLBACK;\n' : input || sql }).stdout.trim();
}
const ledgerSql = "SELECT coalesce(jsonb_agg(version ORDER BY version),'[]') FROM supabase_migrations.schema_migrations;";
const rowsSql = "SELECT encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(s) ORDER BY key)::text,''),'sha256'),'hex') FROM public.site_settings s WHERE key IN ('contact','socials','contact_page','whatsapp','whatsapp_archive','company_contact_legacy_archive');";
function psqlLiteral(value) {
  need(typeof value === 'string' && !/[\r\n\0]/.test(value), 'PSQL_LITERAL');
  return "'" + value.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'";
}
function cutover(p, c, bytes, entrypoint) {
  const document = psqlLiteral(JSON.stringify(JSON.parse(bytes.toString('utf8'))));
  const file = psqlLiteral(entrypoint);
  // No private transport file; suppress client SQL context and session statement logging before expansion.
  const input = Buffer.from([
    '\\set ECHO none', '\\set ECHO_HIDDEN off', '\\set VERBOSITY terse', '\\set SHOW_CONTEXT never',
    "SET log_statement = 'none';", "SET log_min_error_statement = 'panic';",
    "DO $logging$ BEGIN IF current_setting('pgaudit.log',true) IS NOT NULL THEN PERFORM set_config('pgaudit.log','none',false); END IF; END $logging$;",
    '\\set approved_cutover ' + document,
    "SET company_contact.privacy_cutover_approved='on';",
    '\\i ' + file, ''
  ].join('\n'));
  try {
    exec(p, 'psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { env: { PGDATABASE: c.databaseUrl }, input });
  } finally { input.fill(0); }
}
function source(ctx, objectReader) {
  const { policy: p, auth: a } = ctx;
  const gitDir = path.join(ctx.source, '.git'); need(fs.lstatSync(gitDir).isDirectory(), 'NORMAL_GIT_OBJECT_STORE_REQUIRED');
  const raw = objectReader || (args => exec(p, 'git', ['--no-pager', '-c', 'core.fsmonitor=false', '--git-dir', gitDir, ...args], { cwd: ctx.home, env: { GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }).stdout);
  const git = args => raw(args).trim();
  need(git(['rev-parse', a.sourceSha + '^{commit}']) === a.sourceSha, 'SOURCE_NOT_APPROVED_COMMIT');
  const artifacts = new Map();
  const load = file => {
    need(!path.isAbsolute(file) && !file.split(/[\\/]/).includes('..'), 'ARTIFACT_PATH');
    const bytes = Buffer.from(raw(['show', a.sourceSha + ':' + file]), 'utf8'); artifacts.set(file, bytes); return bytes;
  };
  const bytes = load('docs/releases/aka-contact-v2/manifest.json'); need(core.hash(bytes) === a.manifestSha256, 'MANIFEST_HASH'); const m = JSON.parse(bytes);
  for (const f of m.historicalPrerequisites) artifacts.set(f.path, core.historicalArtifact(f, load(f.path)));
  for (const f of [...Object.values(m.releases).flatMap(r => r.migrations), m.operatorCheckpoint.entrypoint, m.operatorCheckpoint.include, m.catalogQuery]) need(core.hash(load(f.source || f.path)) === f.sha256, 'SQL_ARTIFACT_HASH');
  need(JSON.stringify(git(['ls-tree', '--name-only', a.sourceSha + ':supabase/migrations']).split(/\r?\n/).filter(Boolean).sort()) === JSON.stringify(m.historicalPrerequisites.map(h => path.basename(h.path)).sort()), 'ACTIVE_MIGRATION_INVENTORY');
  need(m.deploymentScript?.path === '.github/scripts/deploy-contact.sh' && a.deploymentScriptSha256 === m.deploymentScript.sha256 && a.deploymentScriptSha256 === core.hash(load(m.deploymentScript.path)), 'DEPLOY_SCRIPT_HASH');
  need(m.productionAuthorization?.status === 'EXTERNAL_AUTHORIZATION_REQUIRED' && m.githubActionsProductionExecution === false, 'RELEASE_AUTHORITY');
  need(Array.isArray(m.candidateWorkflows) && m.candidateWorkflows.length === 2, 'WORKFLOW_ARTIFACTS');
  for (const f of m.candidateWorkflows) need(core.hash(load(f.path)) === f.sha256, 'WORKFLOW_ARTIFACT_HASH');
  for (const file of ['manual-release-bootstrap.cjs', 'manual-contact-release.cjs', 'contact-release-guard.cjs']) need(core.hash(load('scripts/' + file)) === p.runtimeSha256[file], 'APPROVED_RUNTIME_SOURCE');
  if (ctx.packageRoot) for (const [file, content] of artifacts) need(fs.readFileSync(path.join(ctx.packageRoot, file)).equals(content), 'PACKAGE_DRIFT');
  ctx.artifacts = artifacts;
  return m;
}
function operatorState(ctx, m, sql) {
  const q = fs.readFileSync(path.join(ctx.packageRoot, m.catalogQuery.path), 'utf8').replace(/;\s*$/, '');
  const catalogSha256 = sql("WITH c AS (" + q + ") SELECT encode(extensions.digest(catalog::text,'sha256'),'hex') FROM c;");
  const a = JSON.parse(sql("SELECT jsonb_build_object('archiveId',value->>'id','archiveSha256',encode(extensions.digest(value::text,'sha256'),'hex')) FROM public.site_settings WHERE key='company_contact_legacy_archive';") || 'null');
  need(a && catalogSha256 === m.catalogSha256, 'OPERATOR_STATE');
  need(sql(fs.readFileSync(path.join(ctx.packageRoot, m.releases['contact-b'].migrations[0].source), 'utf8')) === 'contact_receipt_valid', 'RECEIPT_STATE');
  return { ...a, catalogSha256 };
}
function run(ctx) {
  const p = ctx.policy, a = ctx.auth; authorize(a, p);
  const m = source(ctx); const c = JSON.parse(fs.readFileSync(p.credentialsFile, 'utf8')); need(c.githubToken, 'GITHUB_CREDENTIAL');
  const lock = path.join(p.journalRoot, 'release.lock'); const lockFd = fs.openSync(lock, 'wx', 0o600); fs.writeFileSync(lockFd, a.id); fs.fsyncSync(lockFd); fs.closeSync(lockFd);
  let journal; let ownsWork = false; const work = path.join(p.journalRoot, 'work-' + a.id);
  try {
    journal = reserve(p.journalRoot, a, ctx.authHash);
    ctx.packageRoot = path.join(work, 'approved-source'); need(!fs.existsSync(work), 'WORK_EXISTS');
    fs.mkdirSync(work, { mode: 0o700 }); ownsWork = true;
    for (const [file, bytes] of ctx.artifacts) { const target = path.join(ctx.packageRoot, file); fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 }); fs.writeFileSync(target, bytes, { mode: 0o600, flag: 'wx' }); }
    if (a.action === 'retire-ci') {
      authorize(a, p);
      const operations = retirementPlan(workflows(p, c), runs(p, c), p);
      for (const id of operations.disableWorkflowIds) { authorize(a, p); github(p, c, 'repos/' + REPOSITORY + '/actions/workflows/' + id + '/disable', 'PUT'); }
      for (const id of operations.cancelRunIds) { authorize(a, p); github(p, c, 'repos/' + REPOSITORY + '/actions/runs/' + id + '/cancel', 'POST'); }
      let snapshot; for (let i = 0; i < 30; i++) { snapshot = ciSnapshot(p, c); if (!snapshot.activeRuns.length) break; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000); }
      ciRetired(snapshot, p); journal('PRODUCTION_WORKFLOWS_RETIRED_DRAINED_SECRETS_WITHDRAWN'); return;
    }
    const signer = p.signers?.[p.retirementSignerId]; need(signer && typeof signer.principalId === 'string' && signer.principalId && signer.principalId !== p.operatorId, 'RETIREMENT_SIGNER');
    signer.publicKeyFile = ctx.external(ctx.source, signer.publicKeyFile); need(ctx.digest(signer.publicKeyFile) === signer.sha256, 'RETIREMENT_SIGNER_PIN');
    retirement(ctx.signature(p.retirementFile, p.retirementSignatureFile, signer.publicKeyFile), p);
    ciRetired(ciSnapshot(p, c), p); backup(a, p, ctx);
    const release = plan(a, m); const sql = db(p, c);
    need(sql("SELECT current_user='postgres' AND session_user='postgres' AND current_setting('server_version_num')::int BETWEEN 170000 AND 179999;") === 't', 'EXECUTOR');
    need(JSON.stringify(JSON.parse(sql(ledgerSql))) === JSON.stringify(release.ledger), 'LEDGER');
    if (a.action !== 'security') core.postconditions('security', sql, ctx.packageRoot);
    const before = sql(rowsSql);
    const recheck = () => { authorize(a, p); source(ctx); ciRetired(ciSnapshot(p, c), p); need(sql(rowsSql) === before && JSON.stringify(JSON.parse(sql(ledgerSql))) === JSON.stringify(release.ledger), 'PREFLIGHT_DRIFT'); };
    if (release.operator) {
      const inputFile = ctx.external(ctx.source, a.operatorInputFile);
      const bytes = fs.readFileSync(inputFile);
      try {
        need(core.hash(bytes) === a.operatorInputSha256, 'OPERATOR_INPUT_HASH');
        recheck(); backup(a, p, ctx); authorize(a, p); journal('OPERATOR_STARTING');
        cutover(p, c, bytes, path.join(ctx.packageRoot, m.operatorCheckpoint.entrypoint.path));
      } finally { bytes.fill(0); }
      const observed = operatorState(ctx, m, sql); need(JSON.stringify(JSON.parse(sql(ledgerSql))) === JSON.stringify(release.ledger), 'OPERATOR_LEDGER');
      const receiptFd = fs.openSync(path.join(p.journalRoot, a.id + '.operator.json'), 'wx', 0o600);
      fs.writeFileSync(receiptFd, JSON.stringify({ authorizationSha256: ctx.authHash, signerId: ctx.signerId, sourceSha: a.sourceSha, manifestSha256: a.manifestSha256, operatorInputSha256: a.operatorInputSha256, imageId: a.imageId, ...observed })); fs.fsyncSync(receiptFd); fs.closeSync(receiptFd);
      journal('OPERATOR_COMMITTED_VALIDATED'); return;
    }
    if (['contact-b', 'deploy-retry'].includes(a.action)) {
      need(a.operatorReceipt && path.isAbsolute(a.operatorReceipt.file) && ctx.inside(p.journalRoot, a.operatorReceipt.file) && ctx.digest(a.operatorReceipt.file) === a.operatorReceipt.sha256, 'OPERATOR_RECEIPT');
      const r = JSON.parse(fs.readFileSync(a.operatorReceipt.file, 'utf8')); need(r.sourceSha === a.sourceSha && r.manifestSha256 === a.manifestSha256 && r.operatorInputSha256 === a.operatorInputSha256 && r.imageId === a.imageId && r.archiveSha256 === a.archiveSha256 && r.signerId && r.authorizationSha256, 'OPERATOR_RECEIPT_BINDING');
      need(a.catalogSha256 === m.catalogSha256, 'AUTH_CATALOG'); const observed = operatorState(ctx, m, sql); need(observed.archiveSha256 === a.archiveSha256, 'AUTH_ARCHIVE');
    }
    if (release.migration) {
      const bundleRoot = path.join(work, 'bundle'); core.bundle(m, a.action, bundleRoot, ctx.packageRoot); core.verifyBundle(m, a.action, bundleRoot);
      const v = exec(p, 'supabase', ['--workdir', bundleRoot, '--version']); core.versionOutput(v.stdout, v.stderr);
      const args = ['db', 'push', '--db-url', c.databaseUrl, '--skip-vault', '--workdir', bundleRoot]; const files = m.releases[a.action].migrations.map(f => path.basename(f.releasePath));
      const dry = exec(p, 'supabase', [...args, '--dry-run']); core.dryRun(dry.stdout, dry.stderr, files);
      recheck(); backup(a, p, ctx); core.verifyBundle(m, a.action, bundleRoot); authorize(a, p); journal('MIGRATION_STARTING');
      const applied = exec(p, 'supabase', [...args, '--yes']); core.applyOutput(applied.stdout, applied.stderr, files);
      journal('MIGRATION_RETURNED_SUCCESS'); need(JSON.stringify(JSON.parse(sql(ledgerSql))) === JSON.stringify(release.after), 'POST_LEDGER');
      need(sql(rowsSql) === before, 'CONTACT_DATA_CHANGED'); core.postconditions(a.action, sql, ctx.packageRoot);
    }
    if (release.deploy) {
      authorize(a, p); ciRetired(ciSnapshot(p, c), p); const observed = operatorState(ctx, m, sql); need(observed.archiveSha256 === a.archiveSha256, 'DEPLOY_ARCHIVE');
      const expectedLedger = release.after || release.ledger; need(JSON.stringify(JSON.parse(sql(ledgerSql))) === JSON.stringify(expectedLedger), 'DEPLOY_LEDGER');
      need(c.vps?.host === p.vps?.host && c.vps?.user === p.vps?.user && c.vps?.port === p.vps?.port && /^[a-zA-Z0-9.-]+$/.test(c.vps.host) && /^[a-z_][a-z0-9_-]*$/.test(c.vps.user) && Number.isInteger(c.vps.port) && c.vps.port > 0 && c.vps.port <= 65535, 'VPS_TARGET');
      for (const key of ['privateKeyFile', 'knownHostsFile']) c.vps[key] = ctx.external(ctx.source, c.vps[key]);
      need(ctx.digest(c.vps.knownHostsFile) === a.knownHostsSha256, 'HOST_KEY_APPROVAL'); backup(a, p, ctx); authorize(a, p); journal('DEPLOY_STARTING');
      exec(p, 'ssh', ['-i', c.vps.privateKeyFile, '-p', String(c.vps.port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + c.vps.knownHostsFile, '--', c.vps.user + '@' + c.vps.host, "bash -se -- '" + a.sourceSha + "' '" + a.imageId + "'"], { input: fs.readFileSync(path.join(ctx.packageRoot, '.github/scripts/deploy-contact.sh')) });
      operatorState(ctx, m, sql); need(JSON.stringify(JSON.parse(sql(ledgerSql))) === JSON.stringify(expectedLedger) && sql(rowsSql) === before, 'DEPLOY_POSTCHECK'); journal('DEPLOY_RETURNED_SUCCESS_FUNCTIONAL_ACCEPTANCE_PENDING');
    } else journal('RELEASE_VALIDATED');
  } catch (error) { if (journal) journal('HOLD_UNKNOWN_OR_FAILED_NO_AUTOMATIC_RETRY'); throw error; }
  finally {
    try { if (ownsWork) fs.rmSync(work, { recursive: true, force: true }); }
    finally { fs.unlinkSync(lock); }
  }
}
module.exports = { authorize, retirement, ciRetired, workflowPolicyHash, workflowInventory, retirementPlan, auditedCiDefinition, backup, reserve, plan, source, cutover, run };
if (require.main === module) { console.error('STOP: use the independently installed external bootstrap and fixed trust policy.'); process.exitCode = 1; }
