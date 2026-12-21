/* eslint-disable @typescript-eslint/no-require-imports -- Real Ed25519/bootstrap + disposable PG17; network tools are offline boundaries. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const {test}=require('node:test');
const {fixture}=require('./contact-bridge-operator.fixture.cjs');
const {canonical}=require('./manual-release-bootstrap.cjs');
const root=path.resolve(__dirname,'..'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>fs.readFileSync(path.join(root,f));
const provenance='4ac958b70dcd2e4865f154c99c0bd5d35eab017d',finalSha='d'.repeat(40);
const manifest=JSON.parse(read('docs/releases/aka-contact-v2/manifest.json'));

test('independent signed adapter runs all stages against PG17, recovers committed checkpoints, and never auto-deploys',async t=>{
  const directory=fs.mkdtempSync(path.join(path.dirname(root),'aka-bridge-auth-'));
  let db;const metrics={mutations:0,deploys:0,prepareExecutions:0,finalizeExecutions:0,cliApplied:[],networkAccess:false};
  try{
    db=fixture();
    const source=path.join(directory,'source'),home=path.join(directory,'trusted'),journal=path.join(directory,'journal');
    for(const d of [source,home,journal,path.join(directory,'tools')])fs.mkdirSync(d,{recursive:true,mode:0o700});
    fs.mkdirSync(path.join(source,'.git'));
    const pair=crypto.generateKeyPairSync('ed25519');
    const key=path.join(directory,'approver-public.pem');fs.writeFileSync(key,pair.publicKey.export({type:'spki',format:'pem'}),{mode:0o600});
    const backup=path.join(directory,'synthetic-backup');fs.writeFileSync(backup,'offline fixture only',{mode:0o600});
    const privateInput=path.join(directory,'synthetic-input.json');fs.writeFileSync(privateInput,JSON.stringify(db.input()),{mode:0o600});
    const privateKeyFile=path.join(directory,'offline-ssh-key'),knownHosts=path.join(directory,'known-hosts');
    fs.writeFileSync(privateKeyFile,'offline fixture only',{mode:0o600});fs.writeFileSync(knownHosts,'offline host fingerprint',{mode:0o600});
    const url=new URL('postgresql://db.'+'a'.repeat(20)+'.supabase.co/postgres');url.username='postgres';url.password='offline-fixture-only';url.searchParams.set('sslmode','verify-full');
    const credentialsFile=path.join(directory,'credentials.json');
    fs.writeFileSync(credentialsFile,JSON.stringify({githubToken:'offline-fixture',databaseUrl:url.href,vps:{host:'vps.example.invalid',user:'operator',port:22,privateKeyFile,knownHostsFile:knownHosts}}),{mode:0o600});
    const tools=Object.fromEntries(['git','gh','psql','supabase','ssh'].map(tool=>{
      const file=path.join(directory,'tools','offline-'+tool);fs.writeFileSync(file,'offline boundary '+tool);return [tool,{path:file,sha256:hash(fs.readFileSync(file))}];
    }));
    const runtimeFiles=['manual-release-bootstrap.cjs','manual-contact-release.cjs','contact-release-guard.cjs'];
    for(const f of runtimeFiles)fs.writeFileSync(path.join(home,f),read('scripts/'+f),{mode:0o600});
    const policy={schemaVersion:1,repository:'Magang-Tekan/Autentik-Company-Profile-V2',projectId:'a'.repeat(20),operatorId:'operator',machineId:'offline-machine',credentialEpoch:'fixture-epoch',
      credentialsFile,backupRoot:directory,journalRoot:journal,retirementFile:path.join(directory,'retirement.json'),retirementSignatureFile:path.join(directory,'retirement.sig'),retirementSignerId:'approver',
      maxAuthorizationSeconds:3600,maxBackupAgeSeconds:86400,permittedNonPrivilegedCiSecrets:[],permittedNonPrivilegedCiVariables:[],permittedReadOnlyDeployKeyIds:[],
      ciPolicy:{schemaVersion:1,strategy:'individual-workflows',defaultBranch:'main',retiredWorkflows:[{id:1,path:'.github/workflows/deploy.yml'}],
        approvedNonProductionWorkflows:[{id:2,path:'.github/workflows/ci.yml',sha256:hash(read('.github/workflows/ci.yml')),reviewRef:'offline independent review',sourceRef:finalSha}]},
      runtimeSha256:Object.fromEntries(runtimeFiles.map(f=>[f,hash(read('scripts/'+f))])),tools,
      signers:{approver:{principalId:'independent-owner',publicKeyFile:key,sha256:hash(fs.readFileSync(key))},self:{principalId:'operator',publicKeyFile:key,sha256:hash(fs.readFileSync(key))}},vps:{host:'vps.example.invalid',user:'operator',port:22}};
    const policyHash=hash(Buffer.from(canonical(policy.ciPolicy)));
    const retirement={schemaVersion:2,kind:'aka-ci-retirement',repository:policy.repository,projectId:policy.projectId,credentialEpoch:policy.credentialEpoch,ciPolicySha256:policyHash,
      ciPrivilegedCredentialsRevoked:true,operatorCredentialsUnavailableToActions:true,otherDeployPathsRetired:true,historicalRunsDrained:true,
      reusableWorkflowProductionAccessRevoked:true,oidcProductionTrustRevoked:true,productionRunnerAccessRevoked:true,evidenceRef:'OFFLINE FIXTURE ONLY',
      retiredAt:new Date(Date.now()-1000).toISOString(),expiresAt:new Date(Date.now()+3600000).toISOString()};
    function signed(file,value){const bytes=Buffer.from(canonical(value));fs.writeFileSync(file,bytes,{mode:0o600});fs.writeFileSync(file.replace(/\.json$/,'.sig'),crypto.sign(null,bytes,pair.privateKey),{mode:0o600});}
    signed(policy.retirementFile,retirement);fs.writeFileSync(path.join(home,'trust.json'),JSON.stringify(policy),{mode:0o600});
    let failPrepareAfterCommit=false,failFinalizeAfterCommit=false,liveCiChanged=false;
    const events=[];
    function result(stdout='',stderr='',status=0){return {status,stdout,stderr};}
    function spawn(tool,args,options={}){
      const name=path.basename(tool).replace('offline-','');events.push(name);
      if(name==='git'){
        const command=args.slice(args.indexOf('--git-dir')+2);
        if(command[0]==='rev-parse')return result(command[1].slice(0,40)+'\n');
        if(command[0]==='ls-tree')return result(manifest.historicalPrerequisites.map(f=>path.basename(f.path)).sort().join('\n')+'\n');
        assert.equal(command[0],'show');const ref=command[1].slice(0,40),file=command[1].slice(41);
        const bytes=ref===provenance||file.startsWith('supabase/migrations/')
          ? execFileSync('git',['show',provenance+':'+file],{cwd:root}):read(file);
        return result(bytes.toString('utf8'));
      }
      if(name==='gh'){
        assert.equal(args[args.indexOf('--method')+1],'GET','No GitHub mutation permitted in integration fixture');
        const endpoint=args.at(-1);let value;
        if(endpoint.endsWith('/actions/permissions'))value={enabled:true};
        else if(endpoint.includes('/actions/workflows?'))value={total_count:2,workflows:[{id:1,path:'.github/workflows/deploy.yml',state:'disabled_manually'},{id:2,path:'.github/workflows/ci.yml',state:'active'}]};
        else if(endpoint.includes('/contents/.github/workflows/ci.yml?ref=')){
          const live=endpoint.endsWith('main');assert.ok(live||endpoint.endsWith(finalSha));
          const bytes=live&&liveCiChanged?Buffer.concat([read('.github/workflows/ci.yml'),Buffer.from('\n# unreviewed live definition')]):read('.github/workflows/ci.yml');
          value={encoding:'base64',content:bytes.toString('base64')};
        }
        else if(endpoint.includes('/actions/runs?'))value={total_count:0,workflow_runs:[]};
        else if(endpoint.includes('secrets?'))value={total_count:0,secrets:[]};
        else if(endpoint.includes('variables?'))value={total_count:0,variables:[]};
        else if(endpoint.endsWith('/environments?per_page=100'))value={total_count:0,environments:[]};
        else if(endpoint.endsWith('/actions/runners?per_page=100'))value={total_count:0,runners:[]};
        else if(endpoint.includes('/hooks?')||endpoint.includes('/keys?'))value=[];
        else if(endpoint==='repos/'+policy.repository)value={default_branch:'main'};
        else throw Error('Unclassified offline GitHub endpoint');
        return result(JSON.stringify([value]));
      }
      if(name==='psql'){
        let input=options.input.toString('utf8');
        assert.ok(!JSON.stringify(args).includes('6289900000000'));assert.ok(!JSON.stringify(options.env).includes('6289900000000'));
        const isReadOnly=input.startsWith('BEGIN READ ONLY;');
        if(!isReadOnly){metrics.mutations++;if(input.includes("approved='prepare'"))metrics.prepareExecutions++;if(input.includes("approved='finalize'"))metrics.finalizeExecutions++;}
        input=input.replace(/^\\i '((?:\\.|[^'])*)'$/gm,(_,literal)=>{
          const file=literal.replace(/\\(.)/g,'$1'),normalized=file.replace(/\\/g,'/'),marker='/approved-source/docs/sql/';
          assert.ok(normalized.includes(marker));const relative=normalized.slice(normalized.indexOf(marker)+marker.length);
          assert.deepEqual(fs.readFileSync(file),read('docs/sql/'+relative),'Only sealed approved source may be executed');return "\\i '/reviewed/"+relative+"'";
        });
        const executed=db.query(input,'case0071',{allowFailure:true});
        if(executed.status===0&&input.includes("approved='prepare'")&&failPrepareAfterCommit){failPrepareAfterCommit=false;return result('','injected lost response after committed prepare',1);}
        if(executed.status===0&&input.includes("approved='finalize'")&&failFinalizeAfterCommit){failFinalizeAfterCommit=false;return result('','injected lost response after committed finalize',1);}
        return result(executed.stdout,executed.stderr,executed.status);
      }
      if(name==='supabase'){
        if(args.includes('--version'))return result('2.122.0\n');
        assert.deepEqual(Array.from(args.slice(0,2)),['db','push']);
        const bundle=args[args.indexOf('--workdir')+1],files=fs.readdirSync(path.join(bundle,'supabase/migrations')).sort();
        assert.ok(!files.some(file=>file.startsWith('20261029090100')),'Frozen incompatible receipt must never enter the bundle');
        const ledger=JSON.parse(db.sql("SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations;"));
        const pending=files.filter(file=>!ledger.includes(file.slice(0,14)));assert.equal(pending.length,1);
        if(args.includes('--dry-run'))return result('Finished supabase db push.\n',['DRY RUN: migrations will *not* be pushed to the database.','Connecting to remote database...','Would push these migrations:',...pending.map(f=>' • '+f),''].join('\n'));
        for(const file of pending){const executed=db.query(fs.readFileSync(path.join(bundle,'supabase/migrations',file)),'case0071',{allowFailure:true});if(executed.status!==0)return result('',executed.stderr,1);
          db.sql("INSERT INTO supabase_migrations.schema_migrations(version) VALUES('"+file.slice(0,14)+"');");metrics.cliApplied.push(file.slice(0,14));}
        return result('Finished supabase db push.\n',['Connecting to remote database...','Do you want to push these migrations to the remote database?',...pending.map(f=>' • '+f),' [Y/n] y',...pending.map(f=>'Applying migration '+f+'...'),''].join('\n'));
      }
      if(name==='ssh'){assert.equal(hash(options.input),manifest.deploymentScript.sha256);assert.ok(args.at(-1).includes(finalSha));metrics.deploys++;return result('offline deployment boundary only');}
      throw Error('Unknown subprocess blocked by offline fixture');
    }
    const loaded={exports:{}};
    vm.runInNewContext(read('scripts/manual-contact-release.cjs').toString(),{require:n=>n==='node:child_process'?{spawnSync:spawn}:require(n.startsWith('./')?path.join(__dirname,n):n),module:loaded,exports:loaded.exports,process,Buffer,URL});
    const launcher={exports:{}};
    vm.runInNewContext(read('scripts/manual-release-bootstrap.cjs').toString(),{require:n=>n===path.join(home,'manual-contact-release.cjs')?loaded.exports:require(n),module:launcher,exports:launcher.exports,__dirname:home,process,Buffer,URL});
    const refs={};
    function reference(file){return {file,sha256:hash(fs.readFileSync(file))};}
    function envelope(action,extra={}){const now=Date.now();return {schemaVersion:1,kind:'aka-manual-release',action,id:crypto.randomUUID(),repository:policy.repository,
      operatorId:policy.operatorId,machineId:policy.machineId,projectId:policy.projectId,credentialEpoch:policy.credentialEpoch,
      sourceSha:finalSha,manifestSha256:hash(read('docs/releases/aka-contact-v2/manifest.json')),deploymentScriptSha256:manifest.deploymentScript.sha256,ciPolicySha256:policyHash,
      issuedAt:new Date(now-2000).toISOString(),notBefore:new Date(now-1000).toISOString(),expiresAt:new Date(now+600000).toISOString(),approvalRef:'OFFLINE FIXTURE ONLY',
      backup:{file:backup,projectId:policy.projectId,sha256:hash(fs.readFileSync(backup)),takenAt:new Date(now-1000).toISOString(),restoreTestRef:'disposable fixture only'},
      bridgeSqlSha256:action==='bridge-finalize'?manifest.bridge0071.finalize.sha256:manifest.bridge0071.prepare.sha256,
      operatorInputFile:privateInput,operatorInputSha256:hash(fs.readFileSync(privateInput)),imageId:'sha256:'+'f'.repeat(64),catalogSha256:manifest.catalogSha256,
      knownHostsSha256:hash(fs.readFileSync(knownHosts)),bridgePrepareReceipt:refs.prepare,cutoverReceipt:refs.operator,operatorReceipt:refs.finalize,
      archiveSha256:refs.finalize?JSON.parse(fs.readFileSync(refs.finalize.file)).archiveSha256:undefined,...extra};}
    function invoke(action,extra={},options={}){
      const a=options.auth||envelope(action,extra),file=path.join(directory,a.id+'.json');signed(file,a);
      if(options.badSignature)fs.writeFileSync(file.replace(/\.json$/,'.sig'),Buffer.alloc(64));
      if(options.tamperAction)fs.writeFileSync(file,canonical({...a,action:options.tamperAction}));
      launcher.exports.launch(['--source',source,'--authorization',file,'--signature',file.replace(/\.json$/,'.sig'),'--key-id',options.self?'self':'approver']);
      const receipt=path.join(journal,a.id+'.'+action+'.json');return {auth:a,receipt:fs.existsSync(receipt)?reference(receipt):null};
    }
    const rows=()=>db.sql("SELECT encode(extensions.digest(jsonb_agg(to_jsonb(s) ORDER BY key)::text,'sha256'),'hex') FROM public.site_settings s WHERE key IN ('contact','socials','contact_page','whatsapp','whatsapp_archive','company_contact_legacy_archive');");
    const checkpoint=()=>db.sql("SELECT encode(extensions.digest(to_jsonb(c)::text,'sha256'),'hex') FROM contact_0071_archive.checkpoint c;");
    await t.test('invalid/mutated/self signature stops before any tool or database access',()=>{
      const before=events.length;assert.throws(()=>invoke('bridge-prepare',{}, {badSignature:true}),/SIGNATURE/);
      assert.throws(()=>invoke('bridge-prepare',{}, {tamperAction:'bridge-finalize'}),/SIGNATURE/);
      assert.throws(()=>invoke('bridge-prepare',{}, {self:true}),/INDEPENDENT_SIGNER/);assert.equal(events.length,before);
    });
    await t.test('historical safe CI bytes cannot hide a changed live default-branch definition',()=>{
      const before=metrics.mutations;liveCiChanged=true;
      try{assert.throws(()=>invoke('security'),/CI_WORKFLOW_SOURCE_HASH/);assert.equal(metrics.mutations,before);}
      finally{liveCiChanged=false;}
    });
    await t.test('SECURITY applies only its genuine version',()=>{invoke('security');assert.deepEqual(metrics.cliApplied,['20261029013309']);assert.equal(metrics.deploys,0);});
    await t.test('CONTACT A before independent prepare approval is blocked',()=>{
      const before=metrics.mutations;assert.throws(()=>invoke('contact-a'),/PHASE_RECEIPT/);assert.equal(metrics.mutations,before);
    });
    let lostPrepare;
    await t.test('lost prepare response leaves a committed checkpoint, no fabricated receipt',()=>{
      lostPrepare=envelope('bridge-prepare');failPrepareAfterCommit=true;
      assert.throws(()=>invoke('bridge-prepare',{}, {auth:lostPrepare}),/TOOL_FAILED/);
      assert.equal(db.sql('SELECT state FROM contact_0071_archive.checkpoint;'),'prepared');
      assert.equal(fs.existsSync(path.join(journal,lostPrepare.id+'.bridge-prepare.json')),false);
      assert.ok(fs.readFileSync(path.join(journal,lostPrepare.id+'.jsonl'),'utf8').includes('HOLD_UNKNOWN_OR_FAILED_NO_AUTOMATIC_RETRY'));
    });
    await t.test('nonce replay and unsigned recovery shortcuts cannot repeat preparation',()=>{
      assert.throws(()=>invoke('bridge-prepare',{}, {auth:lostPrepare}),/EEXIST/);
      assert.throws(()=>invoke('bridge-prepare'),/RESUME_APPROVAL/);assert.equal(metrics.prepareExecutions,1);
      const recovered=invoke('bridge-prepare',{resumeCheckpointSha256:checkpoint(),resumeRowsSha256:rows()});refs.prepare=recovered.receipt;
      assert.ok(refs.prepare);assert.equal(metrics.prepareExecutions,1);
    });
    await t.test('a signed stale provenance receipt cannot stand in for final release authority',()=>{
      const forged=path.join(journal,'stale-provenance.json'),r=JSON.parse(fs.readFileSync(refs.prepare.file));
      fs.writeFileSync(forged,JSON.stringify({...r,sourceSha:provenance}));assert.throws(()=>invoke('contact-a',{bridgePrepareReceipt:reference(forged)}),/PHASE_RECEIPT_BINDING/);
      fs.writeFileSync(forged,JSON.stringify({...r,signerId:'self'}));
      assert.throws(()=>invoke('contact-a',{bridgePrepareReceipt:reference(forged)}),/PHASE_RECEIPT_BINDING/);
      fs.writeFileSync(forged,JSON.stringify({...r,authorizationProof:undefined,authorizationSha256:'f'.repeat(64)}));
      assert.throws(()=>invoke('contact-a',{bridgePrepareReceipt:reference(forged)}),/PHASE_AUTH/);
      fs.writeFileSync(forged,JSON.stringify({...r,authorizationProof:{...r.authorizationProof,signature:Buffer.alloc(64).toString('base64')}}));
      assert.throws(()=>invoke('contact-a',{bridgePrepareReceipt:reference(forged)}),/PHASE_AUTH/);
    });
    await t.test('CONTACT A and CUTOVER execute independently; finalize is not implicit',()=>{
      invoke('contact-a');const committed=invoke('operator');refs.operator=committed.receipt;
      assert.ok(refs.operator);assert.equal(metrics.finalizeExecutions,0);assert.equal(metrics.deploys,0);
      assert.equal(db.sql('SELECT state FROM contact_0071_archive.checkpoint;'),'prepared');
      assert.throws(()=>invoke('contact-b',{operatorReceipt:refs.operator}),/PHASE_RECEIPT_BINDING/);
    });
    let lostFinalize;
    await t.test('finalize needs its own valid signature and exact artifact approval',()=>{
      const before=metrics.mutations;assert.throws(()=>invoke('bridge-finalize',{}, {badSignature:true}),/SIGNATURE/);
      assert.throws(()=>invoke('bridge-finalize',{bridgeSqlSha256:manifest.bridge0071.prepare.sha256}),/AUTH_BRIDGE_ARTIFACT/);assert.equal(metrics.mutations,before);
      lostFinalize=envelope('bridge-finalize');failFinalizeAfterCommit=true;
      assert.throws(()=>invoke('bridge-finalize',{}, {auth:lostFinalize}),/TOOL_FAILED/);
      assert.equal(db.sql('SELECT state FROM contact_0071_archive.checkpoint;'),'finalized');
      assert.equal(fs.existsSync(path.join(journal,lostFinalize.id+'.bridge-finalize.json')),false);
    });
    await t.test('fresh signed finalize recovery validates state without reapplying SQL',()=>{
      assert.throws(()=>invoke('bridge-finalize'),/RESUME_APPROVAL/);
      const recovered=invoke('bridge-finalize',{resumeCheckpointSha256:checkpoint(),resumeRowsSha256:rows()});refs.finalize=recovered.receipt;
      assert.ok(refs.finalize);assert.equal(metrics.finalizeExecutions,1);assert.equal(db.hash(),manifest.catalogSha256);
    });
    await t.test('compatibility receipt writes only NEW ledger version; deployment remains blocked until separate approval',()=>{
      invoke('contact-b');assert.equal(metrics.deploys,0);
      assert.deepEqual(metrics.cliApplied,['20261029013309','20261029090000','20261104133255']);
      assert.equal(db.sql("SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='20261029090100';"),'0');
      assert.equal(db.sql("SET ROLE anon;SELECT count(*) FROM public.site_settings WHERE key='company_contact_legacy_archive';"),'0');
      invoke('deploy');assert.equal(metrics.deploys,1);
    });
    t.diagnostic(JSON.stringify({...metrics,disposableDatabase:true,realEd25519Verification:true,finalAuthorizedShaIsSynthetic:true}));
  }finally{if(db)db.close();fs.rmSync(directory,{recursive:true,force:true});}
});
