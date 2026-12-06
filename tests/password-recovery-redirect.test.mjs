import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const auth=fs.readFileSync('js/auth.js','utf8');
const bootstrap=fs.readFileSync('js/bootstrap.js','utf8');
test('recovery requests existing origin root, never a double hash or missing path',async()=>{
 const match=auth.match(/async function resetPassword\(email\) \{[\s\S]*?\n  \}/);
 assert.ok(match);
 let request;
 const context={window:{location:{origin:'https://yw-alpha.vercel.app'}},safeText:s=>s.trim(),resolveLoginIdentifier:async s=>s,requireClient:()=>({auth:{resetPasswordForEmail:async(email,options)=>{request={email,options};return {error:null}}}})};
 const fn=vm.runInNewContext('('+match[0]+')',context);
 assert.equal(await fn('demo@example.invalid'),true);
 assert.equal(request.email,'demo@example.invalid');
 assert.equal(request.options.redirectTo,'https://yw-alpha.vercel.app/');
});
test('existing bootstrap directs recovery to the settings route',()=>{
 assert.match(bootstrap,/if \(type === 'recovery'\) return '#settings';/);
 assert.match(bootstrap,/cleanUrlAfterAuth\(getPostAuthHash\(params, routeHash\)\)/);
});
