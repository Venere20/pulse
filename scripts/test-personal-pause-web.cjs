const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
const {chromium,webkit}=require('C:/Users/39345/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root='.feature-build/personal-pause-web';
(async()=>{
 const all=fs.readdirSync(root+'/_expo/static/js/web').filter(file=>file.endsWith('.js')).map(file=>fs.readFileSync(root+'/_expo/static/js/web/'+file,'utf8')).join('\n');
 for(const text of ['Cooling off personale','android-personal-pause:','2026-11-02-personal-pause-android','COOLING OFF PERSONALE'])assert.equal(all.includes(text),false,'Android feature must be excluded from web bundle: '+text);
 const file=path.resolve('scripts/serve-local-demo.cjs'),moduleFile=new Module(file,module);moduleFile.filename=file;moduleFile.paths=module.paths;moduleFile._compile(fs.readFileSync(file,'utf8').replace("path.resolve(__dirname, '../.feature-build/design-system-2-web')",JSON.stringify(path.resolve(root))),file);const server=moduleFile.exports;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 try{for(const[engine,width]of[[chromium,320],[webkit,390]]){
  const browser=await engine.launch({headless:true,...(engine===chromium?{executablePath:'C:/Users/39345/AppData/Local/ms-playwright/chromium-1194/chrome-win/chrome.exe'}:{})});try{
   const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());await context.routeWebSocket('**/*',socket=>socket.close());
   await context.addInitScript(()=>{localStorage.setItem('pulse-local-demo-login-v1','yes');localStorage.setItem('pulse-draft:release-notes:00000000-0000-4000-8000-000000000001','2026-10-31-lavagna-diario-aliscafo');});
   const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(15000);
   await page.goto(base+'/settings');await page.getByRole('button',{name:'Salva profilo',exact:true}).waitFor();assert.equal((await page.locator('body').innerText()).toLowerCase().includes('cooling off'),false);
   await page.goto(base+'/umore');await page.getByRole('button',{name:'Di cosa avresti bisogno?',exact:true}).waitFor();await page.getByRole('button',{name:'Condividi come mi sento',exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);
   console.log('PASS normal web settings/emotions, no pause UI or Android release, no JS errors or horizontal overflow at '+width+'px.');
  }finally{await browser.close();}
 }}finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
