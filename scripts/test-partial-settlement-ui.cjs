const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
const state=[];let cursor=0,confirm=true,error=null,changed=0;
const calls=[],messages=[];
const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),Fragment:'Fragment',useMemo:fn=>fn(),
 useRef:initial=>{const i=cursor++;if(!(i in state))state[i]={current:initial};return state[i];},
 useState:initial=>{const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],value=>state[i]=typeof value==='function'?value(state[i]):value];}};
const props={visit:{id:'v',start_date:'2026-11-14',end_date:'2026-11-14'},userId:'A',partnerId:'B',
 expenses:[{id:'e',title:'Cena',date:'2026-11-14',amount:33.5,paid_by:'B'}],settlements:[],onChanged:()=>{changed++;}};
const mocks={
 react,'react-native':{View:'View',Platform:{OS:'web'},TouchableOpacity:'TouchableOpacity'},'expo-print':{},'expo-sharing':{},
 '../services/saveState':{trackResult:fn=>fn()},
 '../config/supabase':{supabase:{rpc:async(name,args)=>{calls.push({name,args});return{error};}}},
 '../utils/confirm':{confirmAction:async()=>confirm},
 '../state/AppData':{useAppDataFields:()=>({names:{A:'Giovanni',B:'Partner'}})},
 './ExpensePieChart':{ExpensePieChart:'Chart'},
 '../ui/primitives':Object.fromEntries(['Button','Card','Chip','EmptyState','Input','SectionTitle','T'].map(x=>[x,x])),
 '../ui/layout':{BottomSheet:'Sheet'},'../ui/Icon':{Icon:'Icon'},
 '../ui/Toast':{useToast:()=>({error:m=>messages.push(m),success:m=>messages.push(m)})},
 '../theme/ThemeProvider':{useTheme:()=>({c:{},s:{}})},
};
function load(file){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,
 {module:m,exports:m.exports,require:name=>name in mocks?mocks[name]:load(path.resolve(path.dirname(file),name+'.ts'))});return m.exports;}
const {ExpensesSection}=load('src/components/ExpensesSection.tsx');
const render=()=>{cursor=0;return ExpensesSection(props);};
const walk=n=>Array.isArray(n)?n.flatMap(walk):n&&typeof n==='object'?[n,...walk(n.props?.children),...walk(n.props?.footer)]:[];
const get=(tree,type,label)=>{const n=walk(tree).find(n=>n.type===type&&n.props.label===label);assert.ok(n,label);return n.props;};
(async()=>{
 let tree=render();get(tree,'Button','Registra rimborso').onPress();tree=render();
 get(tree,'Input','Importo restituito (€)').onChangeText('2,00');tree=render();
 assert.equal(get(tree,'Button','Conferma rimborso').disabled,false);
 const press=get(tree,'Button','Conferma rimborso').onPress;
 press();press();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls.length,1,'Double click must not duplicate repayment');
 assert.equal(calls[0].name,'register_visit_settlement');
 assert.equal(calls[0].args.p_amount,2);assert.equal(calls[0].args.p_expected_net,-16.75);assert.equal(changed,1);
 tree=render();assert.equal(walk(tree).find(n=>n.type==='Sheet'&&n.props.title==='Registra rimborso').props.visible,false);
 get(tree,'Button','Registra rimborso').onPress();tree=render();
 for(const value of ['0','17','2abc','2,001']){get(tree,'Input','Importo restituito (€)').onChangeText(value);tree=render();assert.equal(get(tree,'Button','Conferma rimborso').disabled,true);}
 get(tree,'Input','Importo restituito (€)').onChangeText('2');tree=render();
 confirm=false;await get(tree,'Button','Conferma rimborso').onPress();await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,1);
 confirm=true;error={message:'Il saldo è cambiato'};get(render(),'Button','Conferma rimborso').onPress();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(changed,2);assert.ok(messages.some(m=>m.includes('Il saldo è cambiato')));
 assert.equal(walk(render()).find(n=>n.type==='Sheet'&&n.props.title==='Registra rimborso').props.visible,true,'Failure retains editor');
 error=null;await get(render(),'Button','Pareggia i conti').onPress();
 assert.equal(calls.at(-1).args.p_amount,16.75);
 console.log('PASS repayment UI: partial RPC, double click, invalid inputs, cancel, stale balance refresh, failure recovery and full settlement.');
})().catch(e=>{console.error(e);process.exitCode=1;});
