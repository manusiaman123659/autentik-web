/* eslint-disable @typescript-eslint/no-require-imports -- Install this reviewed trust-root launcher OUTSIDE the repository. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function need(value, code) { if (!value) throw new Error(code); }
function digest(file) {
  const h = crypto.createHash('sha256'); const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(1024 * 1024);
  try { let n; while ((n = fs.readSync(fd, buf, 0, buf.length, null))) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest('hex');
}
function inside(root, file) { const relative = path.relative(fs.realpathSync(root), fs.realpathSync(file)); return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)); }
function external(source, file) {
  need(path.isAbsolute(file), 'ABSOLUTE_EXTERNAL_PATH'); const relative = path.relative(source, path.resolve(file));
  need(relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative), 'REPOSITORY_PATH_NOT_TRUSTED');
  const resolved = fs.realpathSync(file); need(!inside(source, resolved), 'REPOSITORY_SYMLINK_NOT_TRUSTED'); return resolved;
}
function canonical(value) {
  const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v;
  return JSON.stringify(sort(value));
}
function signedEnvelope(payloadFile, signatureFile, keyFile) {
  const bytes = fs.readFileSync(payloadFile); need(bytes.length <= 32768, 'AUTH_SIZE');
  const pem = fs.readFileSync(keyFile, 'utf8'); need(pem.startsWith('-----BEGIN PUBLIC KEY-----') && !pem.includes('PRIVATE KEY'), 'PUBLIC_KEY_ONLY');
  const key = crypto.createPublicKey(pem); need(key.asymmetricKeyType === 'ed25519', 'SIGNER_ALGORITHM');
  const sig = fs.readFileSync(signatureFile); need(sig.length === 64 && crypto.verify(null, bytes, key, sig), 'SIGNATURE');
  const value = JSON.parse(bytes.toString('utf8')); need(value && typeof value === 'object' && !Array.isArray(value) && Buffer.from(canonical(value)).equals(bytes), 'CANONICAL_AUTH_REQUIRED');
  return { value, bytes, signature: sig };
}
function signature(payloadFile, signatureFile, keyFile) { return signedEnvelope(payloadFile, signatureFile, keyFile).value; }
function launch(argv) {
  need(argv.length === 8 && argv[0] === '--source' && argv[2] === '--authorization' && argv[4] === '--signature' && argv[6] === '--key-id', 'ARGUMENTS');
  const source = fs.realpathSync(argv[1]); const home = fs.realpathSync(__dirname);
  need(!inside(source, home), 'INSTALL_TRUST_ROOT_OUTSIDE_REPOSITORY');
  const policy = JSON.parse(fs.readFileSync(path.join(home, 'trust.json'), 'utf8'));
  need(policy.schemaVersion === 1 && typeof policy.operatorId === 'string' && policy.operatorId && typeof policy.machineId === 'string' && policy.machineId && typeof policy.credentialEpoch === 'string' && policy.credentialEpoch && /^[a-z0-9]{20}$/.test(policy.projectId || '') && policy.repository === 'Magang-Tekan/Autentik-Company-Profile-V2', 'TRUST_POLICY');
  for (const file of ['manual-release-bootstrap.cjs', 'manual-contact-release.cjs', 'contact-release-guard.cjs']) need(digest(path.join(home, file)) === policy.runtimeSha256?.[file], 'RUNTIME_PIN');
  for (const tool of ['git', 'gh', 'psql', 'supabase', 'ssh']) {
    const spec = policy.tools?.[tool]; need(spec, 'TOOL_PIN'); spec.path = external(source, spec.path); need(digest(spec.path) === spec.sha256, 'TOOL_PIN');
  }
  const authorizationFile = external(source, argv[3]), signatureFile = external(source, argv[5]);
  for (const key of ['credentialsFile', 'backupRoot', 'journalRoot']) policy[key] = external(source, policy[key]);
  const signer = policy.signers?.[argv[7]];
  need(signer && typeof signer.principalId === 'string' && signer.principalId && signer.principalId !== policy.operatorId, 'INDEPENDENT_SIGNER');
  signer.publicKeyFile = external(source, signer.publicKeyFile); need(digest(signer.publicKeyFile) === signer.sha256, 'SIGNER_PIN');
  const envelope = signedEnvelope(authorizationFile, signatureFile, signer.publicKeyFile), auth = envelope.value;
  if (auth.action !== 'retire-ci') for (const key of ['retirementFile', 'retirementSignatureFile']) policy[key] = external(source, policy[key]);
  require(path.join(home, 'manual-contact-release.cjs')).run({ source, home, policy, auth, signerId: argv[7],
    authHash: crypto.createHash('sha256').update(envelope.bytes).digest('hex'), authorizedAt: new Date().toISOString(),
    authorizationProof: { payload: envelope.bytes.toString('base64'), signature: envelope.signature.toString('base64') },
    signature, digest, inside, external });
}
module.exports = { need, digest, inside, external, canonical, signature, launch };
if (require.main === module) {
  try { launch(process.argv.slice(2)); }
  catch { console.error('Manual release STOP. Consult the protected operator journal; no credential or input contents printed.'); process.exitCode = 1; }
}
