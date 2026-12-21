/* eslint-disable @typescript-eslint/no-require-imports -- Unsigned-payload formatting only, no keys or production execution. */
const fs = require('node:fs');
const { canonical } = require('./manual-release-bootstrap.cjs');
try {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw Error();
  fs.writeFileSync(output, canonical(JSON.parse(fs.readFileSync(input, 'utf8'))), { mode: 0o600, flag: 'wx' });
  console.log('Canonical UNSIGNED payload created. Independently review final bytes before signing outside the repository.');
} catch { console.error('Payload preparation failed; no contents printed.'); process.exitCode = 1; }
