/* eslint-disable @typescript-eslint/no-require-imports -- Targeted offline operator-package checks; never connects to a database. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { spawnSync, execFileSync } = require('node:child_process');
const { test } = require('node:test');
const yaml = require('js-yaml');
const core = require('./contact-release-guard.cjs');
const runtime = require('./manual-contact-release.cjs');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'docs/releases/aka-contact-v2/manifest.json')));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const read = file => fs.readFileSync(path.join(root, file));
const git = (...args) => execFileSync('git', args, { cwd: root });
const bash = process.env.AKA_CHECK_BASH || 'bash';
function temporary(run) {
  const directory = fs.mkdtempSync(path.join(root, '.operator-package-check-'));
  try { return run(directory); } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('historical materialization rejects altered raw bytes before accepting canonical LF', () => {
  assert.equal(typeof core.historicalArtifact, 'function', 'Missing explicit raw-to-LF validator');
  const raw = Buffer.from('old\r\n');
  const spec = { rawGitSha256: hash(raw), sha256: hash(Buffer.from('old\n')), materialization: 'CRLF_TO_LF' };
  assert.deepEqual(core.historicalArtifact(spec, raw), Buffer.from('old\n'));
  assert.throws(() => core.historicalArtifact(spec, Buffer.from('old\n')), /HISTORICAL_RAW_HASH/);
  assert.throws(() => core.historicalArtifact({ ...spec, sha256: '0'.repeat(64) }, raw), /HISTORICAL_CANONICAL_HASH/);
  assert.throws(() => core.historicalArtifact({ ...spec, materialization: 'guess' }, raw), /HISTORICAL_ENCODING/);
});

test('source loader materializes real historical Git blobs and rejects raw/artifact/authorization drift', () => temporary(directory => {
  fs.mkdirSync(path.join(directory, '.git'));
  const a = { sourceSha: '1'.repeat(40), manifestSha256: hash(read('docs/releases/aka-contact-v2/manifest.json')),
    deploymentScriptSha256: '6dbb4adb82ccde2ead57f00222300ab6c69e1fbab9fd65aa98a7880789182d61' };
  const policy = { runtimeSha256: Object.fromEntries(['manual-release-bootstrap.cjs','manual-contact-release.cjs','contact-release-guard.cjs'].map(f => [f, hash(read('scripts/' + f))])) };
  const context = () => ({ source: directory, auth: { ...a }, policy });
  function reader(tamper) {
    return args => {
      if (args[0] === 'rev-parse') return a.sourceSha + '\n';
      if (args[0] === 'ls-tree') return manifest.historicalPrerequisites.map(h => path.basename(h.path)).sort().join('\n') + '\n';
      const file = args[1].slice(41);
      let bytes = file.startsWith('supabase/migrations/')
        ? git('show', '28413fa257401a16f177585120dd6582de26c538:' + file) : read(file);
      if (file === tamper) bytes = Buffer.concat([bytes, Buffer.from('\n-- drift')]);
      return bytes.toString('utf8');
    };
  }
  const ctx = context();
  runtime.source(ctx, reader());
  assert.equal(hash(ctx.artifacts.get(manifest.historicalPrerequisites[0].path)), 'f5f23113de9fda9c58c273ca39cbe89c7959a3da6bde52a349388b1d0d5256dd');
  for (const mode of ['security','contact-a','contact-b']) {
    const source = path.join(directory, 'source-' + mode);
    for (const [file, bytes] of ctx.artifacts) {
      fs.mkdirSync(path.dirname(path.join(source, file)), { recursive: true });
      fs.writeFileSync(path.join(source, file), bytes);
    }
    const bundle = path.join(directory, mode);
    core.bundle(manifest, mode, bundle, source);
    core.verifyBundle(manifest, mode, bundle);
    assert.equal(fs.readdirSync(path.join(bundle, 'supabase/migrations')).length,
      { security: 3, 'contact-a': 4, 'contact-b': 5 }[mode]);
  }
  assert.throws(() => runtime.source(context(), reader(manifest.historicalPrerequisites[0].path)), /HISTORICAL_RAW_HASH/);
  assert.throws(() => runtime.source(context(), reader(manifest.catalogQuery.path)), /SQL_ARTIFACT_HASH/);
  const wrongManifest = context(); wrongManifest.auth.manifestSha256 = '0'.repeat(64);
  assert.throws(() => runtime.source(wrongManifest, reader()), /MANIFEST_HASH/);
  const wrongImageHelper = context(); wrongImageHelper.auth.deploymentScriptSha256 = '0'.repeat(64);
  assert.throws(() => runtime.source(wrongImageHelper, reader()), /DEPLOY_SCRIPT_HASH/);
}));

test('production workflow cannot migrate/deploy; validation stays separate and accepts only public build config', () => {
  const production = yaml.load(read('.github/workflows/deploy.yml').toString());
  assert.deepEqual(Object.keys(production.on), ['workflow_dispatch']);
  assert.deepEqual(production.permissions, {});
  assert.deepEqual(Object.keys(production.jobs), ['blocked']);
  for (const step of production.jobs.blocked.steps) {
    assert.equal(step.uses, undefined);
    const result = spawnSync(bash, ['-c', step.run], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr || result.error?.message);
  }
  const text = read('.github/workflows/ci.yml').toString();
  const ci = yaml.load(text);
  assert.ok(ci.on.push && ci.on.pull_request);
  assert.deepEqual(Object.keys(ci.jobs), ['validate']);
  assert.equal(ci.jobs.validate.environment, undefined);
  assert.ok(ci.jobs.validate.steps.some(s => s.run === 'npm run lint'));
  assert.ok(ci.jobs.validate.steps.some(s => s.run === 'npm run build'));
  assert.deepEqual(Object.keys(ci.jobs.validate.env).sort(), [
    'NEXT_PUBLIC_MIDTRANS_CLIENT_KEY','NEXT_PUBLIC_SITE_URL',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','NEXT_PUBLIC_SUPABASE_URL'
  ]);
  runtime.auditedCiDefinition(text, { sha256: hash(Buffer.from(text)) });
  const privileged = text.replace(/NEXT_PUBLIC_SUPABASE_URL/g, 'SUPABASE_DB_PASSWORD');
  assert.throws(() => runtime.auditedCiDefinition(privileged, { sha256: hash(Buffer.from(privileged)) }), /CI_WORKFLOW_CAPABILITY/);
  const bracketSecret = text.replace('secrets.NEXT_PUBLIC_SUPABASE_URL', "secrets['SUPABASE_DB_PASSWORD']");
  assert.throws(() => runtime.auditedCiDefinition(bracketSecret, { sha256: hash(Buffer.from(bracketSecret)) }), /CI_WORKFLOW_CAPABILITY/);
  const policy = { ciPolicy: { schemaVersion: 1, strategy: 'individual-workflows', retiredWorkflows: [{ id: 1, path: '.github/workflows/deploy.yml' }], approvedNonProductionWorkflows: [] } };
  assert.throws(() => runtime.workflowInventory([{ id: 1, path: '.github/workflows/deploy.yml', state: 'active' }], policy), /CI_PRODUCTION_WORKFLOW_ENABLED/);
  assert.throws(() => runtime.workflowInventory([{ id: 1, path: '.github/workflows/deploy.yml', state: 'disabled_manually' }, { id: 2, path: '.github/workflows/ci.yml' }], policy), /CI_UNCLASSIFIED_WORKFLOW/);
});

test('private input round-trips psql quoting over stdin only and buffers clear on failure too', () => {
  const loaded = { exports: {} }; let fail = false; let observed;
  const fakeRequire = name => name === 'node:child_process' ? { spawnSync: (tool, args, options) => {
    const stdin = options.input.toString('utf8');
    assert.ok(Buffer.isBuffer(options.input));
    assert.ok(!JSON.stringify(args).includes('PRIVATE_SENTINEL'));
    assert.ok(!JSON.stringify(options.env).includes('PRIVATE_SENTINEL'));
    assert.deepEqual(Array.from(args), ['-X','-q','-v','ON_ERROR_STOP=1','-f','-']);
    const line = stdin.split('\n').find(v => v.startsWith('\\set approved_cutover '));
    const quoted = line.slice('\\set approved_cutover '.length);
    assert.equal(quoted[0], "'"); assert.equal(quoted.at(-1), "'");
    const json = quoted.slice(1, -1).replace(/\\(.)/g, '$1');
    assert.deepEqual(JSON.parse(json), payload);
    assert.ok(stdin.indexOf("SET log_statement = 'none'") < stdin.indexOf('\\set approved_cutover'));
    assert.ok(stdin.indexOf("SET log_min_error_statement = 'panic'") < stdin.indexOf('\\set approved_cutover'));
    assert.ok(stdin.includes("set_config('pgaudit.log','none',false)"));
    assert.ok(stdin.includes('\\set VERBOSITY terse'));
    assert.ok(stdin.includes('\\set SHOW_CONTEXT never'));
    assert.ok(!/^\\!/m.test(stdin));
    observed = options.input;
    return { status: fail ? 1 : 0, stdout: '', stderr: fail ? 'PRIVATE_SENTINEL' : '' };
  } } : require(name.startsWith('./') ? path.join(__dirname, name) : name);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'manual-contact-release.cjs'), 'utf8'), {
    require: fakeRequire, module: loaded, exports: loaded.exports, process, Buffer, URL
  });
  assert.equal(typeof loaded.exports.cutover, 'function', 'Missing private stdin transport');
  const payload = { text: "PRIVATE_SENTINEL ' quote \\ backslash\n\\! injected\r\n", unicode: '日本語' };
  const config = { tools: { psql: { path: 'offline-psql-boundary' } } };
  const credentials = { databaseUrl: 'postgresql://offline' };
  const entrypoint = path.join(root, manifest.operatorCheckpoint.entrypoint.path);
  loaded.exports.cutover(config, credentials, Buffer.from(JSON.stringify(payload)), entrypoint);
  assert.ok(observed.every(byte => byte === 0));
  fail = true;
  assert.throws(() => loaded.exports.cutover(config, credentials, Buffer.from(JSON.stringify(payload)), entrypoint), /TOOL_FAILED/);
  assert.ok(observed.every(byte => byte === 0));
  assert.throws(() => loaded.exports.cutover(config, credentials, Buffer.from('{}'), 'bad\npath'), /PSQL_LITERAL/);
});

test('reviewed deploy helper refuses invalid identities before any VPS commands', () => {
  const file = '.github/scripts/deploy-contact.sh';
  assert.equal(hash(read(file)), '6dbb4adb82ccde2ead57f00222300ab6c69e1fbab9fd65aa98a7880789182d61');
  const syntax = spawnSync(bash, ['-n', file], { cwd: root, encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr || syntax.error?.message);
  for (const args of [['bad', 'sha256:' + 'a'.repeat(64)], ['a'.repeat(40), 'bad']]) {
    const result = spawnSync(bash, [file, ...args], { cwd: root, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.ok(!result.stderr.includes('/root/project'), 'Must stop before touching the VPS app directory');
  }
});

test('failed operator work cleans its own files/lock but preserves pre-existing evidence', () => temporary(directory => {
  fs.mkdirSync(path.join(directory, '.git'));
  const journalRoot = path.join(directory, 'journal'); fs.mkdirSync(journalRoot, { mode: 0o700 });
  const credentialsFile = path.join(directory, 'credentials.json');
  fs.writeFileSync(credentialsFile, '{"githubToken":"offline-token"}', { mode: 0o600 });
  const policy = {
    repository: 'Magang-Tekan/Autentik-Company-Profile-V2', operatorId: 'operator', machineId: 'offline', projectId: 'a'.repeat(20), credentialEpoch: 'epoch',
    journalRoot, credentialsFile,
    ciPolicy: { schemaVersion: 1, strategy: 'individual-workflows', retiredWorkflows: [{ id: 1, path: '.github/workflows/deploy.yml' }], approvedNonProductionWorkflows: [] },
    runtimeSha256: Object.fromEntries(['manual-release-bootstrap.cjs','manual-contact-release.cjs','contact-release-guard.cjs'].map(f => [f, hash(read('scripts/' + f))])),
    tools: { git: { path: 'offline-git' }, gh: { path: 'offline-gh' } }
  };
  const loaded = { exports: {} };
  const fakeRequire = name => name === 'node:child_process' ? { spawnSync: (tool, args) => {
    if (tool === 'offline-gh') return { status: 1, stdout: '', stderr: 'offline-failure' };
    assert.equal(tool, 'offline-git');
    const command = args.slice(args.indexOf('--git-dir') + 2);
    if (command[0] === 'rev-parse') return { status: 0, stdout: '1'.repeat(40) + '\n' };
    if (command[0] === 'ls-tree') return { status: 0, stdout: manifest.historicalPrerequisites.map(h => path.basename(h.path)).sort().join('\n') + '\n' };
    const file = command[1].slice(41);
    const bytes = file.startsWith('supabase/migrations/') ? git('show', '28413fa257401a16f177585120dd6582de26c538:' + file) : read(file);
    return { status: 0, stdout: bytes.toString('utf8') };
  } } : require(name.startsWith('./') ? path.join(__dirname, name) : name);
  vm.runInNewContext(read('scripts/manual-contact-release.cjs').toString(), { require: fakeRequire, module: loaded, exports: loaded.exports, process, Buffer, URL });
  for (const preexisting of [false, true]) {
    const now = Date.now();
    const auth = {
      schemaVersion: 1, kind: 'aka-manual-release', action: 'retire-ci', id: crypto.randomUUID(),
      repository: policy.repository, operatorId: policy.operatorId, machineId: policy.machineId, projectId: policy.projectId, credentialEpoch: policy.credentialEpoch,
      sourceSha: '1'.repeat(40), manifestSha256: hash(read('docs/releases/aka-contact-v2/manifest.json')),
      deploymentScriptSha256: manifest.deploymentScript.sha256, ciPolicySha256: runtime.workflowPolicyHash(policy),
      issuedAt: new Date(now - 2000).toISOString(), notBefore: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 60000).toISOString(), approvalRef: 'offline-fixture'
    };
    const work = path.join(journalRoot, 'work-' + auth.id);
    if (preexisting) { fs.mkdirSync(work); fs.writeFileSync(path.join(work, 'evidence'), 'preserve'); }
    assert.throws(() => loaded.exports.run({ source: directory, home: directory, policy, auth, authHash: 'a'.repeat(64) }), preexisting ? /WORK_EXISTS/ : /TOOL_FAILED/);
    assert.equal(fs.existsSync(path.join(journalRoot, 'release.lock')), false);
    assert.ok(fs.readFileSync(path.join(journalRoot, auth.id + '.jsonl'), 'utf8').includes('HOLD_UNKNOWN_OR_FAILED_NO_AUTOMATIC_RETRY'));
    if (preexisting) assert.equal(fs.readFileSync(path.join(work, 'evidence'), 'utf8'), 'preserve');
    else assert.equal(fs.existsSync(work), false);
    assert.equal(fs.readFileSync(credentialsFile, 'utf8'), '{"githubToken":"offline-token"}');
  }
}));

test('manifest distinguishes provenance from unissued production authority and pins executable source', t => {
  t.diagnostic(JSON.stringify(Object.fromEntries(['.github/workflows/deploy.yml','.github/workflows/ci.yml'].map(file => [file, hash(read(file))]))));
  assert.equal(manifest.provenance.reviewedContactCommit, 'c260548d54e6ff5f7aa781932a0be090a92c3214');
  assert.equal(manifest.productionAuthorization.status, 'EXTERNAL_AUTHORIZATION_REQUIRED');
  assert.equal(manifest.productionAuthorization.receiptIssuedByThisPackage, false);
  assert.ok(manifest.productionAuthorization.requiredBindings.includes('sourceSha'));
  assert.ok(manifest.productionAuthorization.requiredImageBindings.includes('imageId'));
  assert.ok(manifest.productionAuthorization.requiredBindings.includes('manifestSha256'));
  for (const spec of [manifest.deploymentScript, ...manifest.candidateWorkflows]) {
    assert.equal(hash(read(spec.path)), spec.sha256, 'Executable artifact hash: ' + spec.path);
  }
  assert.equal(manifest.githubActionsProductionExecution, false);
  for (const spec of [...Object.values(manifest.releases).flatMap(r => r.migrations),
    manifest.operatorCheckpoint.entrypoint, manifest.operatorCheckpoint.include, manifest.catalogQuery]) {
    const file = spec.source || spec.path;
    assert.equal(hash(read(file)), spec.sha256, 'Reviewed SQL hash: ' + file);
    assert.deepEqual(read(file), git('show', 'c260548d54e6ff5f7aa781932a0be090a92c3214:' + file));
  }
});
