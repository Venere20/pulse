const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
function load(file,mocks={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9,jsx:ts.JsxEmit.React}}).outputText,{module:m,exports:m.exports,require:name=>{assert.ok(name in mocks,'Unmocked '+name);return mocks[name];},Map,Set,Date,Promise,Error,console,setTimeout});return m.exports;}
(async()=>{
 const {createPersonalPauseState,personalPauseAllows}=load('src/features/personalPause/state.ts');
 const disk=new Map(),storage={getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v)};
 let state=createPersonalPauseState(storage),emitted=0;const stop=state.subscribe(()=>emitted++);
 assert.equal(state.read('A'),false);state.write('A',true);assert.equal(state.read('A'),true);assert.equal(state.read('B'),false);assert.equal(emitted,1);stop();
 state=createPersonalPauseState(storage);assert.equal(state.read('A'),true,'Manual pause survives process restart without expiry');state.write('A',false);assert.equal(state.read('A'),false);
 const broken=createPersonalPauseState({getItem:()=>null,setItem:()=>{throw Error('full');}});assert.throws(()=>broken.write('A',true),/full/);assert.equal(broken.read('A'),false,'Failed persistence cannot claim activation');
 for(const path of ['/','/umore','/play/daily','/play/wyr'])assert.equal(personalPauseAllows(path),true);
 for(const path of ['/canvas','/play/tris','/play/daily/secret','/visit/123','/avvisi','/memories','/settings'])assert.equal(personalPauseAllows(path),false,path);
 const web=load('src/features/personalPause/runtime.ts');assert.equal(web.personalPauseQuiet(),false);

 let quiet=false,handler,token='ExponentPushToken[test]',permissionCalls=0,hold,delayed=false;
 const writes=[],scheduled=new Map(),native=load('src/services/nativePushQueue.ts');
 const api={setNotificationHandler:h=>handler=h,setNotificationChannelAsync:async()=>{},AndroidImportance:{MAX:5},getPermissionsAsync:async()=>{permissionCalls++;return{status:'granted',granted:true}},getExpoPushTokenAsync:async()=>({data:token}),
 cancelAllScheduledNotificationsAsync:async()=>scheduled.clear(),dismissAllNotificationsAsync:async()=>{},cancelScheduledNotificationAsync:async id=>scheduled.delete(id),getAllScheduledNotificationsAsync:async()=>[...scheduled.values()],SchedulableTriggerInputTypes:{DATE:'date'},scheduleNotificationAsync:async n=>scheduled.set(n.identifier,n)};
 const pause={personalPauseQuiet:()=>quiet};const session=load('src/services/localReminderSession.ts',{'../features/personalPause/runtime':pause});
 const n=load('src/services/notification.ts',{'expo-device':{isDevice:true},'expo-notifications':api,'react-native':{Platform:{OS:'android'}},'../config/supabase':{supabase:{rpc:async(name,args)=>{writes.push({name,args});if(delayed){delayed=false;await new Promise(resolve=>hold=resolve);}return{error:null};}}},'./gameActivity':{suppressGameNotice:()=>false},'./localReminderSession':session,'../features/personalPause/runtime':pause,'./nativePushQueue':native});
 assert.equal(await n.registerForPushNotificationsAsync('A'),true);assert.equal(writes[0].args.p_token,token);
 quiet=true;n.resetPushRegistration();await n.setNativePushRegistration(null);assert.equal(writes.at(-1).args.p_token,null);const count=writes.length,permissions=permissionCalls;
 assert.equal(await n.registerForPushNotificationsAsync('A'),false);assert.equal(writes.length,count);assert.equal(permissionCalls,permissions,'Paused foreground/restart never requests or registers a token');
 for(const url of ['/','/umore','/play/daily','/play/wyr','/checkin','/canvas']){const result=await handler.handleNotification({request:{content:{data:{url}}}});assert.equal(result.shouldShowBanner,false);assert.equal(result.shouldShowList,false);assert.equal(result.shouldPlaySound,false);}
 session.activateLocalReminders('A');const ticket=session.reminderSession();assert.equal(session.reminderSessionCurrent(ticket),false,'Local reminders cannot be scheduled while paused');
 quiet=false;assert.equal(session.reminderSessionCurrent(ticket),true);n.resetPushRegistration();assert.equal(await n.registerForPushNotificationsAsync('A'),true);assert.equal((await handler.handleNotification({request:{content:{data:{}}}})).shouldShowBanner,true);
 // A registration already in flight must finish before the pause removes its token.
 n.resetPushRegistration();delayed=true;const registering=n.registerForPushNotificationsAsync('A');while(!hold)await new Promise(resolve=>setTimeout(resolve,0));quiet=true;const muting=n.setNativePushRegistration(null);hold();await Promise.all([registering,muting]);assert.equal(writes.at(-1).args.p_token,null,'Last cloud write is always mute');
 assert.ok(writes.every(w=>w.name==='register_my_push'&&w.args.p_kind==='native'),'No web token, shared preferences or app data changed');

 // Exercise the real Android provider and route boundary with native UI primitives mocked.
 let cursor=0,slots=[],context,path='/',failMute=false,confirmed=true,cleared=0,dismissed=0,registered=0,refresh=0;const errors=[],moves=[];
 const react={useLayoutEffect:fn=>fn(),createElement:(type,props,...children)=>({type,props:{...props,children}}),createContext:value=>(context=value,{Provider:'Provider'}),useContext:()=>context,useState(initial){const index=cursor++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return[slots[index],value=>slots[index]=typeof value==='function'?value(slots[index]):value];},useRef(initial){const index=cursor++;if(!(index in slots))slots[index]={current:initial};return slots[index];},useSyncExternalStore:(_subscribe,snapshot)=>snapshot()};
 state=createPersonalPauseState(storage);const runtime={owner:'',changing:false};const fields={userId:'A',refresh:async()=>refresh++};
 const auth={profile:{id:'A'},email:'a@example.test',signOut:async()=>{}};
 const mocks={react,'react-native':{View:'View'},'expo-notifications':{cancelAllScheduledNotificationsAsync:async()=>cleared++,dismissAllNotificationsAsync:async()=>dismissed++},'expo-router':{router:{replace:path=>moves.push(path)},usePathname:()=>path},'../../state/Auth':{useAuth:()=>auth},'../../state/AppData':{useAppDataFields:()=>fields},'../../theme/ThemeProvider':{useTheme:()=>({s:{md:12,sm:8}})},'../../ui/layout':{Screen:'Screen',Header:'Header'},'../../ui/primitives':Object.fromEntries(['Button','Card','Chip','Input','T'].map(name=>[name,name])),'../../ui/Toast':{useToast:()=>({success:()=>{},error:m=>errors.push(m)})},'../../utils/confirm':{confirmAction:async()=>confirmed},'../drafts/useDraftField':{},'../../components/PulseButton':{},'../../components/LastPulseCard':{},'../../components/MoodSelector':{},'../../types/pulse':{},'../../config/supabase':{},'../../services/saveState':{},'../FeatureFrame':{},'../../services/notification':{setNativePushRegistration:async()=>{if(failMute)throw Error('offline');return true},resetPushRegistration:()=>{},registerForPushNotificationsAsync:async()=>registered++},'./runtime.android':{personalPauseRuntime:runtime,personalPauseState:state},'./state':{personalPauseAllows}};
 const ui=load('src/features/personalPause/PersonalPause.android.tsx',mocks);
 const render=()=>{cursor=0;const outer=ui.PersonalPauseProvider({children:'app'});const tree=outer.type(outer.props);context=tree.props.value;return context;};
 let value=render();assert.equal(value.active,false);confirmed=false;await value.change(true);assert.equal(render().active,false);assert.equal(cleared,0);
 confirmed=true;failMute=true;await render().change(true);assert.equal(render().active,false);assert.equal(runtime.changing,false);assert.deepEqual(errors,['offline']);
 failMute=false;await render().change(true);assert.equal(render().active,true);assert.equal(cleared,1);assert.equal(dismissed,1);assert.equal(runtime.changing,false);
 for(const allowed of ['/umore','/play/daily','/play/wyr']){path=allowed;assert.equal(ui.PersonalPauseGate({children:'allowed-screen'}).props.children[0],'allowed-screen');}
 for(const blocked of ['/','/settings','/canvas','/play/tris','/visit/123','/avvisi']){path=blocked;assert.equal(ui.PersonalPauseGate({children:'blocked-screen'}).type,'Screen');}
 const pulses=[];let phrase='  Ciao  ';
 Object.assign(mocks['../drafts/useDraftField'],{useDraftField:(_scope,field,initial)=>[field==='message'?phrase:initial,value=>{if(field==='message')phrase=value;}]});
 Object.assign(mocks['../../components/MoodSelector'],{MOODS:[{id:'thinking',label:'Ti penso',emoji:'❤️'},{id:'miss_you',label:'Mi manchi',emoji:'🫂'}]});
 Object.assign(mocks['../../types/pulse'],{PULSE_MESSAGE_MAX:140});
 Object.assign(mocks['../../components/PulseButton'],{PulseButton:'PulseButton'});Object.assign(mocks['../../components/LastPulseCard'],{LastPulseCard:'LastPulseCard'});
 Object.assign(mocks['../../services/saveState'],{trackResult:fn=>fn(),uncertainWrite:()=>false});Object.assign(mocks['../FeatureFrame'],{useFeatureAction:()=>({busy:false,run:async fn=>fn()})});
 Object.assign(mocks['../../config/supabase'],{supabase:{from:table=>({insert:async rows=>{assert.equal(table,'pulse_logs');pulses.push(...rows);return{error:null};}})}});
 const nodes=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(nodes):[node,...nodes(node.props?.children)];
 path='/';const pulseElement=nodes(ui.PersonalPauseGate({children:'hidden-home'})).find(node=>node.type?.name==='PausedPulse');assert.ok(pulseElement);let pulseTree=pulseElement.type(pulseElement.props);
 await nodes(pulseTree).find(node=>node.type==='PulseButton').props.onPress();assert.equal(pulses[0].sender_id,'A');assert.equal(pulses[0].message,'Ciao');assert.equal(phrase,'');
 await nodes(pulseTree).find(node=>node.type==='LastPulseCard').props.onReply('miss_you','partner-pulse');assert.equal(pulses[1].reply_to,'partner-pulse');assert.equal(pulses[1].type,'miss_you');
 assert.equal(ui.PersonalPauseHidden({children:'unrelated-modal'}),null);
 await render().change(false);assert.equal(render().active,false);assert.ok(registered>=1);assert.ok(refresh>=1);assert.equal(ui.PersonalPauseGate({children:'full-app'}).props.children[0],'full-app');
 // New email using a recycled profile must not inherit another account's pause.
 state.write('A:a@example.test',true);auth.email='new@example.test';slots=[];assert.equal(render().active,false);
 const normal=load('src/features/personalPause/PersonalPause.tsx',{react});assert.equal(normal.PersonalPauseSettings(),null);assert.equal(normal.PersonalPauseGate({children:'normal-web'}).props.children[0],'normal-web');
 console.log('PASS personal pause: manual persistence/account isolation, Android route allowlist, blocked links, settings/deactivation, activation failure/cancel, foreground notifications, local reminders, cloud token removal, registration races, recovery and web isolation. No live user data changed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
