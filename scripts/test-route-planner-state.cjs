const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
function load(file,mocks={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9,jsx:ts.JsxEmit.React}}).outputText,{module:m,exports:m.exports,require:n=>{if(n==='./ports')return load('src/features/journeys/ports.ts');if(n==='./diary')return load('src/features/journeys/diary.ts');if(n==='./routeTime')return load('src/features/journeys/routeTime.ts');if(n==='./routeOptions')return load('src/features/journeys/routeOptions.ts');if(n==='./RouteOptionDetails')return {RouteOptionDetails:'RouteOptionDetails'};assert.ok(n in mocks,n);return mocks[n];},Date,Intl,Response,Error,setTimeout:fn=>{fn();return 0;}});return m.exports;}
function harness(userId=A,partnerId=B,options={}){
 let cursor=0;const slots=[],saved=[],errors=[],plans=[];let fail=false;
 const react={useEffect:()=>{},createElement:(type,props,...children)=>({type,props:{...props,children}}),useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},useRef(initial){const i=cursor++;if(!(i in slots))slots[i]={current:initial};return slots[i];}};
 const visit={id:'v',journey_plan:{legs:[]}};
 const {RoutePlanner}=load('src/features/journeys/RoutePlanner.tsx',{
 react,'react-native':{View:'View',ScrollView:'ScrollView',TouchableOpacity:'Touchable',useWindowDimensions:()=>({height:844,width:390}),Linking:{}},'../../ui/primitives':Object.fromEntries(['Button','Card','Chip','Input','T'].map(n=>[n,n])),
 '../../theme/ThemeProvider':{useTheme:()=>({c:{},isDark:true})},'../../ui/DateField':{DateField:'Date'},'../../config/supabase':{supabase:{functions:{invoke:async(name,{body})=>{
 if(body.action==='lookup')return{data:{places:[{name:'Beverello',lat:40.8388,lon:14.2548}]}};
 plans.push(body);if(fail)return{error:{message:'Provider offline'},data:{error:'Provider offline'}};
 if(body.mode==='hydrofoil'){const start=body.day+'T'+body.hour+':00+01:00';return{data:{options:[{meters:33000,seconds:2700,start,end:new Date(Date.parse(start)+2700000).toISOString(),complete:true,uncertain:false,legs:[]}]}};}
 const start=body.day+'T'+body.hour+':00+01:00';return{data:{options:[1000,9999].map((meters,i)=>({meters,seconds:600+i*600,start,end:new Date(Date.parse(start)+600000+i*600000).toISOString(),complete:true,uncertain:false,legs:[],...(options.historical?{scheduleBasis:{kind:'current-estimate',requestedTime:start,serviceTime:new Date(Date.parse(start)+14*86400000).toISOString(),serviceDay:'2026-11-03',serverDay:'2026-11-02'}}:{})}))}};
 }}}},'../FeatureFrame':{useFeatureAction:()=>({busy:false,run:async fn=>{try{await fn();}catch(e){errors.push(e.message);}}})},
 '../useFeatureRows':{featureRpc:async(name,args)=>{saved.push({name,...args});return {...args.p_record,saved_at:"2026-10-31T12:00:00Z"};}},'../../utils/confirm':{confirmAction:async()=>true},
 });
 const walk=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(walk):typeof n.type==='function'?walk(n.type(n.props)):[n,...walk(n.props?.children)];
 const all=()=>{cursor=0;return walk(RoutePlanner({visit,userId,partnerId,myCity:'Napoli',onChanged:async()=>{},...options}));};
 const find=(type,label)=>{const n=all().find(n=>n.type===type&&n.props.label===label);assert.ok(n,type+' '+label);return n.props;};
 const press=label=>{const n=all().find(n=>n.props?.label===label||n.props?.accessibilityLabel===label);assert.ok(n,label);return n.props.onPress();};
 const add=async()=>{find('Input','Luogo, stazione o locale').onChangeText('Beverello');await press('Cerca luogo');await press('Beverello · Luogo trovato');};
 return{all,find,press,add,saved,plans,errors,visit,fail:value=>fail=value};
}
(async()=>{
 const ids=[];
 for(const[user,partner]of[[A,B],[B,A]]){const h=harness(user,partner);await h.press('Pianifica percorsi e tappe');await h.press('Modifica percorso');h.find('Chip','Il mio percorso').onPress();await h.add();await h.press('Calcola');await h.press('Conferma e salva');assert.deepEqual(h.errors,[]);const l=h.saved[0].p_legs[0];assert.equal(l.participants[0],user);assert.ok(l.id.length<=60);ids.push(l.id);}
 assert.notEqual(ids[0],ids[1],'Personal IDs must identify the participant, not the viewer');
 const h=harness();await h.press('Pianifica percorsi e tappe');await h.add();await h.add();await h.press('Calcola');
 assert.equal(h.plans.length,2);await h.press('Tratta 1, Napoli Centrale verso Beverello');const alternate=h.all().find(n=>n.props.accessibilityRole==='radio'&&n.props.accessibilityLabel.includes('9,999 km'));assert.ok(alternate);await alternate.props.onPress();
 await h.press('Calcola');assert.equal(h.plans.length,3,'Only the invalidated suffix is fetched');assert.equal(h.plans[2].hour,'10:20','Next stage follows the selected alternative');
 await h.press('Conferma e salva');assert.equal(h.saved[0].p_legs[0].distance_m,9999,'Chosen alternative survives recalculation and save');
 await h.press('Modifica percorso');h.find('Input','Partenza · ora italiana (HH:MM)').onChangeText('11:00');await h.press('Calcola');assert.equal(h.plans.length,5,'Changing departure invalidates all cached options');
 h.find('Input','Partenza · ora italiana (HH:MM)').onChangeText('12:00');h.fail(true);await h.press('Calcola');assert.match(h.errors.at(-1),/Provider offline/);
 assert.ok(h.all().some(n=>n.type==='T'&&n.props.children.some(t=>typeof t==='string'&&t.startsWith('Calcolo interrotto.'))),'Failed request has a terminal message');
 assert.equal(h.find('Button','Conferma e salva').disabled,true);h.fail(false);await h.press('Calcola');assert.equal(h.find('Button','Conferma e salva').disabled,false);
 const suffix=harness();await suffix.press('Pianifica percorsi e tappe');await suffix.add();await suffix.press('Calcola');assert.equal(suffix.plans.length,1);
 await suffix.add();await suffix.press('Calcola');assert.equal(suffix.plans.length,2,'Appending a stop preserves the calculated prefix');
 await suffix.press('Azioni tappa 2');suffix.find('Input','Sosta tappa 2 · minuti (0–720)').onChangeText('10');await suffix.press('Calcola');assert.equal(suffix.plans.length,3,'A stopover changes only departures from that stop onward');
 assert.equal(suffix.plans[2].hour,'10:20');await suffix.press('Azioni tappa 3');await suffix.press('Rimuovi');await suffix.press('Calcola');assert.equal(suffix.plans.length,3,'Removing the last stop preserves the earlier calculation');
 const restored=harness();restored.visit.journey_diary=[h.saved[0].p_record];await restored.press('Pianifica percorsi e tappe');assert.equal(restored.plans.length,0);assert.equal(restored.find('Button','Conferma e salva').disabled,false);assert.equal(restored.all().filter(n=>n.type==='RouteOptionDetails')[0].props.option.archived,true);
 const sea=harness();await sea.press('Pianifica percorsi e tappe');await sea.press('Azioni tappa 1');await sea.press('Rimuovi');await sea.press('Aggiungi Ischia Porto');await sea.press('Aggiungi Molo Beverello');await sea.press('Calcola');assert.equal(sea.plans[0].mode,'hydrofoil');await sea.press('Conferma e salva');assert.equal(sea.saved[0].p_legs.length,1);assert.equal(sea.saved[0].p_legs[0].distance_m,33000);assert.equal(sea.saved[0].p_legs[0].mode,'Aliscafo');assert.equal(sea.saved[0].p_legs[0].source,'reference');
 const hist=harness(A,B,{historical:true});hist.visit.start_date='2026-10-20';await hist.press('Pianifica percorsi e tappe');await hist.add();await hist.add();await hist.press('Calcola');assert.ok(hist.plans[1].referenceTime,'Later stages carry the same current timetable reference');await hist.press('Conferma e salva');assert.equal(hist.saved[0].p_record.stages[0].option.scheduleBasis.serviceDay,'2026-11-03','Historical estimate provenance remains in the saved diary');
 const separate=harness();separate.visit.start_date='2026-10-20';await separate.press('Pianifica percorsi e tappe');await separate.press('Modifica percorso');assert.equal(separate.find('Date','Giorno del percorso').value,'2026-10-20');for(let i=0;i<19;i++)await separate.add();const countStops=()=>separate.all().filter(n=>n.props.accessibilityLabel?.startsWith('Azioni tappa ')).length;assert.equal(countStops(),20);await separate.press('Il mio percorso');assert.equal(countStops(),2);assert.ok(separate.all().some(n=>n.props.children?.includes('Ischia Porto')));await separate.add();assert.equal(countStops(),3);await separate.press('Percorso del partner');assert.equal(countStops(),2);assert.ok(separate.all().some(n=>n.props.children?.includes('San Marcellino–Frignano')));await separate.press('Insieme');assert.equal(countStops(),20);await separate.press('Il mio percorso');assert.equal(countStops(),3,'Own unsaved stops remain separate from twenty shared stops');await separate.press('Ritorno');assert.equal(countStops(),2);console.log('PASS meeting-date calendar and isolated own/partner/shared drafts, personal defaults and return direction.');
 console.log('PASS diary rehydration without provider calls and explicit hydrofoil-only stage counted once.');
 console.log('PASS actual planner: participant IDs; chosen alternative preserved; dependent-only recalculation including added/removed stops and stopovers; changed departure invalidates; failed API terminal message and retry.');
})().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={harness};
