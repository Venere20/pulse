const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite');
const id='11111111-1111-4111-8111-111111111111',visit='22222222-2222-4222-8222-222222222222';
const M=require('./helpers/load-routing.cjs').loadRouting();
function service(options={}){
 const Clock=options.now?class extends Date{constructor(...args){super(...(args.length?args:[options.now]));}static now(){return Date.parse(options.now);}}:Date;
 let handler,calls=0,budgets=0;const rpcs=[],requests=[];
 const source=fs.readFileSync('supabase/functions/journey-plan/index.ts','utf8').replace(/^import .*?;\r?\n/gm,'');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:1,target:9}}).outputText,{...require('./helpers/load-routing.cjs').loadRouting('supabase/functions/_shared/historical.js'),...M,...require('./helpers/load-routing.cjs').loadRouting('supabase/functions/_shared/hydrofoil.js'),URL,Date:Clock,Intl,Response,Request,AbortSignal,console,
  Deno:{env:{get:k=>({SUPABASE_URL:'https://fixture.invalid',SUPABASE_ANON_KEY:'public'})[k]},serve:fn=>handler=fn},
  createClient:()=>({auth:{getUser:async()=>({data:{user:options.badAuth?null:{id}},error:null})},rpc:async name=>{rpcs.push(name);if(name==='get_journey_context')return{data:options.denied?null:{me:id},error:null};budgets++;return{data:!options.overBudget,error:null};}}),
  fetch:async url=>{calls++;const u=new URL(url);requests.push(u);assert.equal(u.hostname,'api.transitous.org');if(u.pathname.includes('geocode'))return Response.json(options.places??[{name:'KFC',lat:40.84,lon:14.25,areas:[]}]);const start=u.searchParams.get('time'),end=new Date(Date.parse(start)+600000).toISOString();return Response.json(options.plan??{direct:[{duration:600,startTime:start,endTime:end,legs:[{mode:'WALK',duration:600,distance:1090,startTime:start,endTime:end,from:{name:'START'},to:{name:'END'}}]}],itineraries:[]});}
 });return{send:(body={},auth='Bearer fixture')=>handler(new Request('https://fixture.invalid',{method:'POST',headers:{Authorization:auth},body:JSON.stringify({visitId:visit,...body})})),calls:()=>calls,budgets:()=>budgets,rpcs,requests};
}
(async()=>{
 const input={preset:'shared',direction:'out',mode:'walk',day:'2026-10-31',hour:'11:00',from:{name:'Beverello',lat:40.8388,lon:14.2548},to:{name:'KFC',lat:40.84,lon:14.25}};
 let s=service();assert.equal((await s.send(input,'')).status,401);assert.equal(s.calls(),0);
 s=service({badAuth:true});assert.equal((await s.send(input)).status,401);assert.equal(s.calls(),0);
 s=service({denied:true});assert.equal((await s.send(input)).status,403);assert.equal(s.calls(),0);
 s=service({overBudget:true});assert.equal((await s.send(input)).status,429);assert.equal(s.calls(),0);
 s=service();assert.equal((await s.send({...input,from:{name:'bad',lat:999,lon:14}})).status,400);assert.equal(s.calls(),0);
 let r=await s.send(input),d=await r.json();assert.equal(r.status,200);assert.equal(d.options[0].meters,1090);assert.equal(d.options[0].legs[0].from,'Beverello');assert.equal(s.calls(),1);await s.send(input);assert.equal(s.calls(),1);assert.equal(s.budgets(),1,'Cache hit never spends budget');
 r=await s.send({action:'lookup',text:'KFC',near:input.from});assert.equal((await r.json()).places[0].name,'KFC');assert.equal(s.calls(),2);
 const stop={name:'NAPOLI CENTRALE',type:'STOP',id:'it-trenitalia_09218:station',lat:40.852,lon:14.272,modes:['REGIONAL_RAIL']};
 s=service({places:[{name:'Napoli Centrale',type:'PLACE',id:'node/1',category:'pub_16',lat:40.844,lon:14.225},stop]});
 d=await(await s.send({action:'lookup',mode:'train',text:'Napoli Centrale',near:input.from})).json();
 assert.equal(d.places[0].providerId,stop.id);assert.equal(d.places[1].category,'Locale');assert.equal(s.requests[0].searchParams.get('type'),'STOP,PLACE,ADDRESS');assert.ok(!s.requests[0].searchParams.get('mode').split(',').includes('SUBWAY'));
 assert.equal((await s.send({action:'lookup',mode:'plane',text:'Napoli',near:input.from})).status,400);assert.equal(s.calls(),1,'Invalid search type spends no provider request');
 assert.equal((await s.send({...input,from:{...input.from,kind:'STOP',providerId:'bad\nid'}})).status,400);assert.equal(s.calls(),1);
 s=service({plan:{direct:[],itineraries:[{legs:[{mode:'REGIONAL_RAIL'},{mode:'SUBWAY'}]}]}});
 d=await(await s.send({...input,mode:'train',from:{...input.from,kind:'STOP',providerId:'it-trenitalia_09005'}})).json();
 assert.equal(d.options.length,0);assert.match(d.notice,/Treno e metro/);assert.equal(s.requests[0].searchParams.get('fromPlace'),'it-trenitalia_09005');assert.ok(!s.requests[0].searchParams.get('transitModes').split(',').includes('SUBWAY'));
 s=service();const sea={...input,mode:'hydrofoil',from:{name:'Ischia Porto',lat:40.7436008,lon:13.942932},to:input.from};
 for(const [from,to]of[[sea.from,sea.to],[sea.to,sea.from]]){const response=await s.send({...sea,from,to});assert.equal(response.status,200);const plan=await response.json();assert.equal(plan.options[0].meters,33000);assert.equal(plan.options[0].seconds,2700);assert.equal(plan.options[0].legs[0].timingSource,'reference');}
 assert.equal(s.calls(),0);assert.equal(s.budgets(),0,'Personal sea reference makes no provider requests');
 assert.equal((await s.send({...sea,mode:'walk'})).status,400);assert.equal((await s.send({...input,mode:'hydrofoil'})).status,400);
 s=service({now:'2026-11-02T12:00:00Z'});const first=await(await s.send({...input,day:'2026-10-20'})).json(),second=await(await s.send({...input,day:'2026-10-27'})).json();assert.equal(s.calls(),1,'Historical dates share the current-service cache without mixing diary dates');assert.equal(first.options[0].start,M.romeInstant('2026-10-20','11:00'));assert.equal(second.options[0].start,M.romeInstant('2026-10-27','11:00'));assert.equal(first.options[0].scheduleBasis.serviceDay,'2026-11-03');assert.equal(first.options[0].seconds,600);assert.equal(s.requests[0].searchParams.get('time'),M.romeInstant('2026-11-03','11:00'));
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create function public.my_profile_id()returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function public.is_couple_member()returns boolean language sql as $$select public.my_profile_id()='${id}'::uuid$$;`);
  await db.exec(fs.readFileSync('supabase/migrations/20261030101906_routing_budget.sql','utf8'));await db.exec(`set role authenticated;set request.jwt.claim.sub='${id}';`);
  assert.equal((await db.query('select claim_routing_request() ok')).rows[0].ok,true);assert.equal((await db.query('select claim_routing_request() ok')).rows[0].ok,false);await assert.rejects(db.query('select * from routing_budget'));
  await db.exec("reset role;update routing_budget set requests=120,last_at=now()-interval '2 seconds';set role authenticated;");assert.equal((await db.query('select claim_routing_request() ok')).rows[0].ok,false);
  await db.exec("reset role;update routing_budget set day=day-1,last_at=now()-interval '2 seconds';set role authenticated;");assert.equal((await db.query('select claim_routing_request() ok')).rows[0].ok,true);
  await db.exec(`set request.jwt.claim.sub='${visit}';`);await assert.rejects(db.query('select claim_routing_request()'));await db.exec('reset role;set role anon');await assert.rejects(db.query('select claim_routing_request()'));
 }finally{await db.close();}
 console.log('PASS production routing: auth/membership, input validation, provider allowlist, complete geometry normalization, lookup/cache, no API calls on denied/over-budget inputs, server quota/throttle/day reset and outsider/anonymous/table access denial. No live API calls.');
})().catch(e=>{console.error(e);process.exitCode=1;});
