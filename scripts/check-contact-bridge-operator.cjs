/* eslint-disable @typescript-eslint/no-require-imports -- Targeted offline adapter/auth checks. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const vm=require('node:vm');
const {test}=require('node:test');
const runtime=require('./manual-contact-release.cjs');
const bootstrap=require('./manual-release-bootstrap.cjs');
const root=path.resolve(__dirname,'..');
const manifest=()=>JSON.parse(fs.readFileSync(path.join(root,'docs/releases/aka-contact-v2/manifest.json')));
const policy={repository:'Magang-Tekan/Autentik-Company-Profile-V2',operatorId:'operator',machineId:'offline',projectId:'a'.repeat(20),credentialEpoch:'test',
  ciPolicy:{schemaVersion:1,strategy:'individual-workflows',retiredWorkflows:[{id:1,path:'.github/workflows/deploy.yml'}],approvedNonProductionWorkflows:[]}};
function auth(action){const now=Date.now();return {schemaVersion:1,kind:'aka-manual-release',action,id:crypto.randomUUID(),repository:policy.repository,
  operatorId:policy.operatorId,machineId:policy.machineId,projectId:policy.projectId,credentialEpoch:policy.credentialEpoch,
  sourceSha:'d'.repeat(40),manifestSha256:'e'.repeat(64),ciPolicySha256:runtime.workflowPolicyHash(policy),
  issuedAt:new Date(now-2000).toISOString(),notBefore:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString(),approvalRef:'offline-independent-approval',
  bridgeSqlSha256:'b'.repeat(64),imageId:'sha256:'+'1'.repeat(64),operatorInputSha256:'2'.repeat(64)};}

test('prepare/finalize are separately authorized actions, never automatic cutover side effects',()=>{
  assert.doesNotThrow(()=>runtime.authorize(auth('bridge-prepare'),policy));
  assert.doesNotThrow(()=>runtime.authorize(auth('bridge-finalize'),policy));
  const missing=auth('bridge-finalize');delete missing.bridgeSqlSha256;
  assert.throws(()=>runtime.authorize(missing,policy),/AUTH_BRIDGE_ARTIFACT/);
  const expired=auth('bridge-prepare');expired.expiresAt=new Date(0).toISOString();
  assert.throws(()=>runtime.authorize(expired,policy),/AUTH_TIME/);
});

test('plans separate cutover, finalize, receipt migration and deployment with exact ledgers',()=>{
  const m=manifest();
  const prepare=runtime.plan(auth('bridge-prepare'),m);
  assert.equal(prepare.bridge,'prepare');assert.equal(prepare.migration,false);assert.equal(prepare.deploy,false);
  const cutover=runtime.plan(auth('operator'),m);assert.equal(cutover.operator,true);assert.equal(cutover.deploy,false);
  const finalize=runtime.plan(auth('bridge-finalize'),m);assert.equal(finalize.bridge,'finalize');assert.equal(finalize.deploy,false);
  assert.equal(runtime.plan(auth('contact-b'),m).deploy,false);
  assert.equal(runtime.plan(auth('deploy'),m).deploy,true);
  assert.equal(m.releases['contact-b'].migrations[0].version,'20261104133255');
  assert.ok(!m.releases['contact-b'].expectedLedgerAfter.includes('20261029090100'));
  assert.equal(m.provenance.reviewedReleaseSourceSha,'4ac958b70dcd2e4865f154c99c0bd5d35eab017d');
});

test('recovery requires newly signed explicit checkpoint and row fingerprints',()=>{
  assert.equal(typeof runtime.resumeApproval,'function');
  const a=auth('bridge-finalize'),state={checkpointSha256:'a'.repeat(64)},rows='c'.repeat(64);
  assert.throws(()=>runtime.resumeApproval(a,state,rows),/RESUME_APPROVAL/);
  a.resumeCheckpointSha256=state.checkpointSha256;a.resumeRowsSha256=rows;
  assert.doesNotThrow(()=>runtime.resumeApproval(a,state,rows));
  assert.throws(()=>runtime.resumeApproval(a,state,'0'.repeat(64)),/RESUME_APPROVAL/);
});

test('a CI source reference must be an immutable commit, never a moving branch',()=>{
  const copy=structuredClone(policy);
  copy.ciPolicy.approvedNonProductionWorkflows=[{id:2,path:'.github/workflows/ci.yml',sha256:'a'.repeat(64),reviewRef:'approved-review',sourceRef:'release/aka-release-1'}];
  assert.throws(()=>runtime.workflowPolicyHash(copy),/CI_SOURCE_REF/);
  copy.ciPolicy.approvedNonProductionWorkflows[0].sourceRef='d'.repeat(40);
  assert.doesNotThrow(()=>runtime.workflowPolicyHash(copy));
});

test('imported bridge artifacts match reviewed proposal bytes and six original SQL stay immutable',()=>{
  const m=manifest(),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
  assert.ok(m.bridge0071,'Manifest needs explicit bridge contract');
  for(const spec of [m.bridge0071.prepare,m.bridge0071.finalize,m.bridge0071.preflight,...m.releases['contact-b'].migrations]){
    assert.equal(hash(fs.readFileSync(path.join(root,spec.source||spec.path))),spec.sha256);
  }
  assert.equal(m.preservedReviewedSql.length,6);
  for(const spec of m.preservedReviewedSql)assert.equal(hash(fs.readFileSync(path.join(root,spec.path))),spec.sha256);
  assert.equal(m.catalogSha256,'917c9e841be4b7a5ce5e48308f930e4dc4bd6634bc1c2e4f01f7b6b76eb810a5');
});

// Exercise the real private helper through a test-only VM export; production exports stay unchanged.
function receiptFixture(run){
  const directory=fs.mkdtempSync(path.join(path.dirname(root),'aka-receipt-race-'));
  try{
    const journal=path.join(directory,'journal'),source=path.join(directory,'source');
    fs.mkdirSync(journal,{mode:0o700});fs.mkdirSync(source,{mode:0o700});
    const pair=crypto.generateKeyPairSync('ed25519'),key=path.join(directory,'public.pem');
    fs.writeFileSync(key,pair.publicKey.export({type:'spki',format:'pem'}),{mode:0o600});
    const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
    const p={...policy,journalRoot:journal,signers:{approver:{principalId:'independent-approver',publicKeyFile:key,sha256:hash(fs.readFileSync(key))}}};
    const prior=auth('bridge-prepare'),payload=Buffer.from(bootstrap.canonical(prior)),time=new Date().toISOString();
    const receipt={schemaVersion:1,kind:'aka-contact-phase',action:'bridge-prepare',artifactSha256:prior.bridgeSqlSha256,
      projectId:p.projectId,operatorId:p.operatorId,machineId:p.machineId,credentialEpoch:p.credentialEpoch,
      sourceSha:prior.sourceSha,manifestSha256:prior.manifestSha256,signerId:'approver',
      authorizationId:prior.id,authorizationSha256:hash(payload),authorizedAt:time,completedAt:time,
      authorizationProof:{payload:payload.toString('base64'),signature:crypto.sign(null,payload,pair.privateKey).toString('base64')},rowsSha256:'a'.repeat(64)};
    const approved=Buffer.from(JSON.stringify(receipt)),replacement=Buffer.from(JSON.stringify({...receipt,rowsSha256:'f'.repeat(64)}));
    const file=path.join(journal,'phase.json');fs.writeFileSync(file,approved,{mode:0o600});
    const stats={receiptReads:0,receiptDigestCalls:0,afterDigestReplacements:0,bufferReads:0};let mode='none';
    const instrumentedFs={...fs,readFileSync:(target,options)=>{
      const bytes=fs.readFileSync(target,options);
      if(target===file){stats.receiptReads++;if(Buffer.isBuffer(bytes))stats.bufferReads++;
        if(mode==='after-buffer'&&stats.receiptReads===1)fs.writeFileSync(file,replacement);}
      return bytes;
    }};
    const ctx={policy:p,auth:prior,source,inside:bootstrap.inside,external:bootstrap.external,
      digest:target=>{const value=hash(instrumentedFs.readFileSync(target));if(target===file){stats.receiptDigestCalls++;
        if(mode==='after-digest'){fs.writeFileSync(file,replacement);stats.afterDigestReplacements++;}}
        return value;}};
    const loaded={exports:{}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'manual-contact-release.cjs'),'utf8')+
      '\nmodule.exports.receiptReaderForTest=readPhase;',{
      require:name=>name==='node:fs'?instrumentedFs:require(name.startsWith('./')?path.join(__dirname,name):name),
      module:loaded,exports:loaded.exports,process,Buffer,URL
    });
    const read=reference=>loaded.exports.receiptReaderForTest(ctx,reference||{file,sha256:hash(approved)},'bridge-prepare',prior.bridgeSqlSha256);
    run({file,approved,replacement,receipt,stats,hash,read,setMode:value=>{mode=value;}});
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
}

test('receipt race: replacement between legacy digest and parse cannot replace approved fields',()=>receiptFixture(f=>{
  f.setMode('after-digest');
  const result=f.read();
  assert.equal(result.rowsSha256,f.receipt.rowsSha256,'Legacy race processed replacement bytes not covered by the approved hash');
  assert.equal(f.stats.receiptReads,1,'Receipt must have exactly one content read');
  assert.equal(f.stats.bufferReads,1,'The content read must return a Buffer');
  assert.equal(f.stats.receiptDigestCalls,0,'No separate file-based digest is allowed');
}));

test('receipt race: file replacement after Buffer capture does not affect the processed object',()=>receiptFixture(f=>{
  f.setMode('after-buffer');
  const result=f.read();
  assert.deepEqual(fs.readFileSync(f.file),f.replacement,'The deterministic replacement must actually occur');
  assert.equal(result.rowsSha256,f.receipt.rowsSha256);
  assert.equal(f.stats.receiptReads,1);assert.equal(f.stats.bufferReads,1);
}));

test('receipt valid bytes are accepted with one Buffer read',()=>receiptFixture(f=>{
  assert.equal(f.read().rowsSha256,f.receipt.rowsSha256);
  assert.equal(f.stats.receiptReads,1);assert.equal(f.stats.bufferReads,1);
}));

test('receipt hash mismatch is rejected before parsing even if the file is invalid JSON',()=>receiptFixture(f=>{
  fs.writeFileSync(f.file,'not-json');
  assert.throws(()=>f.read(),/PHASE_RECEIPT$/);
}));

test('receipt size limit remains inclusive at131072 bytes and fails closed above it',()=>{
  receiptFixture(f=>{
    const padded=Buffer.concat([f.approved,Buffer.alloc(131072-f.approved.length,32)]);fs.writeFileSync(f.file,padded);
    assert.equal(f.read({file:f.file,sha256:f.hash(padded)}).rowsSha256,f.receipt.rowsSha256);
  });
  receiptFixture(f=>{
    const oversized=Buffer.alloc(131073,32);fs.writeFileSync(f.file,oversized);
    assert.throws(()=>f.read({file:f.file,sha256:f.hash(oversized)}),/PHASE_RECEIPT_SIZE/);
  });
});

test('receipt matching hash with invalid or empty JSON still fails closed',()=>{
  for(const content of ['{',''])receiptFixture(f=>{
    const bytes=Buffer.from(content);fs.writeFileSync(f.file,bytes);
    assert.throws(()=>f.read({file:f.file,sha256:f.hash(bytes)}),error=>error.name==='SyntaxError');
  });
});
