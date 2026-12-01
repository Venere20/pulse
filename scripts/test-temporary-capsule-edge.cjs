const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), assert = require('node:assert/strict');
let handler, authError = false, signingError = false, consumeError = false, consumeCalls = 0, pathCalls = 0;
const id = '11111111-1111-4111-8111-111111111111', photo = id+'/photo.jpg';
const createClient = (_, key, options) => key === 'admin' ? {
 storage: { from: bucket => { assert.equal(bucket,'capsules'); return { createSignedUrls: async (paths,ttl) => {
  assert.deepEqual(Array.from(paths),[photo]); assert.equal(ttl,3600);
  return signingError ? {error:{message:'Offline'}} : {data:[{path:photo,signedUrl:'https://test/signed'}],error:null};
 } }; } },
} : {
 auth: { getUser: async () => ({error:authError ? {} : null,data:{user:authError ? null : {id:'auth-user'}}}) },
 rpc: async (name,args) => {
  assert.equal(options.global.headers.Authorization,'Bearer user-jwt');
  assert.equal(args.p_id,id);
  if(name==='temporary_capsule_paths') {pathCalls++;return {data:[photo],error:null};}
  assert.equal(name,'consume_temporary_capsule');consumeCalls++;
  assert.deepEqual(Array.from(args.p_expected_paths),[photo]);
  return consumeError ? {error:{message:'Capsula non disponibile'}} : {data:{capsule_id:id,body:'Segreto',photo_paths:[photo]},error:null};
 },
};
const source = fs.readFileSync('supabase/functions/open-temporary-capsule/index.ts','utf8');
const code = ts.transpileModule(source,{compilerOptions:{module:1,target:9}}).outputText;
const moduleStub = {exports:{}};
vm.runInNewContext(code,{require:()=>({createClient}),exports:moduleStub.exports,module:moduleStub,Response,
 Deno:{env:{get:name=>({SUPABASE_URL:'https://test',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'admin'})[name]},serve:fn=>handler=fn}});
const request = (body={capsule_id:id,unlock_manual:true}, token=true) => new Request('https://test/open',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer user-jwt'}:{})},body:JSON.stringify(body)});
(async()=>{
 assert.equal((await handler(new Request('https://test',{method:'OPTIONS'}))).status,200);
 assert.equal((await handler(request({},false))).status,401);
 authError=true;assert.equal((await handler(request())).status,401);authError=false;
 assert.equal((await handler(request({capsule_id:'forged/path'}))).status,400);
 assert.equal(consumeCalls,0); assert.equal(pathCalls,0);
 signingError=true;assert.equal((await handler(request())).status,503);assert.equal(consumeCalls,0,'Signing failure leaves capsule intact');signingError=false;
 consumeError=true;const denied=await handler(request());assert.equal(denied.status,409);assert.equal('photo_urls' in await denied.json(),false,'Losing reader never receives signed URLs');consumeError=false;
 const response=await handler(request());assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
 const payload=await response.json();assert.equal(payload.body,'Segreto');assert.equal(payload.photo_urls[photo],'https://test/signed');
 console.log('PASS temporary capsule edge: CORS, authentication, input validation, user-scoped RPC, signing before consumption, race rejection and uncached content.');
})().catch(error=>{console.error(error);process.exitCode=1;});
