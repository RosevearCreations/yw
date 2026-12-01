import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {generateKeyPairSync,verify} from 'node:crypto';import {handleSysopTelemetry,SYSOP_TELEMETRY_PATH,SYSOP_TELEMETRY_CHALLENGE_HEADER} from '../server/sysop-telemetry-v1.mjs';
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
test('Build423 YW telemetry is signed, read-only and tenant-free',async()=>{const {privateKey,publicKey}=generateKeyPairSync('ed25519');const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-token',ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
 const unauth=await handleSysopTelemetry({request:new Request('https://yw.invalid'+SYSOP_TELEMETRY_PATH),env,nowMs:1800000000000});assert.equal(unauth.status,401);
 const req=new Request('https://yw.invalid'+SYSOP_TELEMETRY_PATH,{headers:{'x-rosevear-telemetry-token':'synthetic-token'}});const res=await handleSysopTelemetry({request:req,env,nowMs:1800000000000});assert.equal(res.status,200);const body=await res.json();
 assert.equal(body.payload.appId,'yw');assert.equal(body.payload.tenantId,null);assert.equal(body.payload.authorizesAction,false);assert.equal(body.payload.sysop.bootTimeMs,null);assert.equal(body.payload.metrics.requests,null);
 assert.ok(verify(null,Buffer.from(canonical(body.payload)),publicKey,Buffer.from(body.signature,'hex')));});
test('Build423 YW telemetry stays NOT_ENROLLED without signer',async()=>{const req=new Request('https://yw.invalid'+SYSOP_TELEMETRY_PATH,{headers:{'x-rosevear-telemetry-token':'x'}});const res=await handleSysopTelemetry({request:req,env:{},sourceCommit:'a'.repeat(40)});assert.equal(res.status,503);});

test('Build428 YW publishes the canonical telemetry path through Vercel',()=>{const vercel=JSON.parse(fs.readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));assert.ok(vercel.rewrites.some(x=>x.source===SYSOP_TELEMETRY_PATH&&x.destination==='/api/internal/rosevear/sysop/telemetry/v1'));const route=fs.readFileSync(new URL('../api/internal/rosevear/sysop/telemetry/v1.js',import.meta.url),'utf8');assert.ok(route.includes("new URL(SYSOP_TELEMETRY_PATH,'https://source.invalid')"));});


test('Build430 YW binds a valid sweep challenge inside the signed v1.2 payload',async()=>{const {privateKey,publicKey}=generateKeyPairSync('ed25519');const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-token',ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)};const challenge='c'.repeat(64);const req=new Request('https://yw.invalid'+SYSOP_TELEMETRY_PATH,{headers:{'x-rosevear-telemetry-token':'synthetic-token',[SYSOP_TELEMETRY_CHALLENGE_HEADER]:challenge}});const res=await handleSysopTelemetry({request:req,env,nowMs:1800000000000});assert.equal(res.status,200);const body=await res.json();assert.equal(body.payload.protocolVersion,'1.2');assert.equal(body.payload.challenge,challenge);assert.ok(verify(null,Buffer.from(canonical(body.payload)),publicKey,Buffer.from(body.signature,'hex')));});

test('Build430 YW rejects malformed sweep challenges before signing',async()=>{const {privateKey}=generateKeyPairSync('ed25519');const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'synthetic-token',ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)};const req=new Request('https://yw.invalid'+SYSOP_TELEMETRY_PATH,{headers:{'x-rosevear-telemetry-token':'synthetic-token',[SYSOP_TELEMETRY_CHALLENGE_HEADER]:'bad'}});const res=await handleSysopTelemetry({request:req,env});assert.equal(res.status,400);const body=await res.json();assert.equal(body.state,'DENY_CHALLENGE');});

import {buildIncomingTelemetryRequest} from '../api/internal/rosevear/sysop/telemetry/v1.js';

test('P1: Vercel telemetry adapter preserves query and denies foreign tenant scope',async()=>{
 const {privateKey}=generateKeyPairSync('ed25519');
 const env={ROSEVEAR_SYSOP_TELEMETRY_READ_TOKEN:'test-only-token',
  ROSEVEAR_SYSOP_TELEMETRY_PRIVATE_KEY_PEM:privateKey.export({format:'pem',type:'pkcs8'}),
  VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
 const headers={'x-rosevear-telemetry-token':'test-only-token',
  [SYSOP_TELEMETRY_CHALLENGE_HEADER]:'b'.repeat(64)};
 const requested='/api/internal/rosevear/sysop/telemetry/v1?tenant_id=unauthorized-test-tenant';
 const wrapped=buildIncomingTelemetryRequest({method:'GET',url:requested,headers});
 assert.equal(new URL(wrapped.url).pathname,SYSOP_TELEMETRY_PATH);
 assert.equal(new URL(wrapped.url).search,'?tenant_id=unauthorized-test-tenant');
 const denied=await handleSysopTelemetry({request:wrapped,env});
 assert.equal(denied.status,404);
 assert.equal((await denied.json()).state,'DENY_SCOPE');
 const legit=buildIncomingTelemetryRequest({method:'GET',url:'/api/internal/rosevear/sysop/telemetry/v1',headers});
 const allowed=await handleSysopTelemetry({request:legit,env});
 assert.equal(allowed.status,200);
 assert.equal((await allowed.json()).payload.challenge,'b'.repeat(64));
});
