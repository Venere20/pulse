const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
const {chromium,webkit}=require('C:/Users/39345/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const A='00000000-0000-4000-8000-000000000001',V='00000000-0000-4000-8000-000000000010';
(async()=>{
 const file=path.resolve('scripts/serve-local-demo.cjs'),m=new Module(file,module);m.filename=file;m.paths=module.paths;m._compile(fs.readFileSync(file,'utf8').replace("path.resolve(__dirname, '../.feature-build/design-system-2-web')",JSON.stringify(path.resolve('.feature-build/adult-badge-web'))),file);const server=m.exports;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 try{for(const[engine,width]of[[chromium,320],[webkit,390],[chromium,1280]]){
  const browser=await engine.launch({headless:true,...(engine===chromium?{executablePath:'C:/Users/39345/AppData/Local/ms-playwright/chromium-1194/chrome-win/chrome.exe'}:{})});try{
   const context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());await context.routeWebSocket('**/*',socket=>socket.close());
   await context.addInitScript(({A,V})=>{
    localStorage.setItem('pulse-local-demo-login-v1','yes');localStorage.setItem('pulse-draft:release-notes:'+A,'2026-10-31-lavagna-diario-aliscafo');
    document.addEventListener('DOMContentLoaded',()=>{const original=window.fetch;const visits=[0,1,2].map((index)=>({id:index?V.slice(0,-1)+String(index):V,title:index===2?'Incontro senza etichetta':'Incontro etichettato '+index,start_date:'2090-01-0'+(index+1),end_date:'2090-01-0'+(index+1),location:'Napoli',meeting_point:'Napoli Centrale',status:'planned',created_by:A,is_adult:index!==2}));
     window.fetch=async(input,options={})=>{const url=new URL(typeof input==='string'?input:input.url,location.href);if(url.pathname==='/rest/v1/visits'){const filtered=url.searchParams.get('id')?visits.filter(visit=>'eq.'+visit.id===url.searchParams.get('id')):visits;return new Response(JSON.stringify(new Headers(options.headers).get('Accept')?.includes('vnd.pgrst.object')?filtered[0]:filtered),{headers:{'content-type':'application/json'}});}return original(input,options);};
    });
   },{A,V});
   const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
   const badges=()=>page.locator('[aria-label="Incontro con etichetta più diciotto"]');
   await page.goto(base+'/meetings');await page.getByText('Il prossimo incontro',{exact:true}).waitFor();assert.equal(await badges().count(),0,'No +18 on meeting cards');
   await page.goto(base+'/visit/'+V);await badges().waitFor();const badge=await badges().boundingBox(),title=await page.getByText('Dettaglio incontro',{exact:true}).boundingBox();assert.ok(badge.x>=title.x+title.width-1&&badge.x+badge.width<=width&&badge.y<110,JSON.stringify({badge,title}));assert.ok(badge.width>=40&&badge.height>=40);await page.screenshot({path:'.feature-build/adult-badge-header-'+width+'.png'});
   await page.goto(base+'/visit/'+V.slice(0,-1)+'2');await page.getByText('Incontro senza etichetta',{exact:true}).waitFor();assert.equal(await badges().count(),0);
   await page.goto(base+'/');await page.getByRole('button',{name:'Impostazioni',exact:true}).waitFor();assert.equal(await badges().count(),0);
   await page.goto(base+'/per-noi');await page.getByText('Piccoli gesti, ogni giorno',{exact:false}).waitFor();assert.equal(await badges().count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);console.log('PASS +18 header-only placement, 40px badge, flagged-only list/detail, no Home/Per noi label, no JS errors at '+width+'px.');
  }finally{await browser.close();}
 }}finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
