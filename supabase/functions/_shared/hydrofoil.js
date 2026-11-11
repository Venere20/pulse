const ISCHIA=[40.7436008,13.942932],BEVERELLO=[40.8388,14.2548];
const near=(p,xy)=>Math.abs(p.lat-xy[0])<=.005&&Math.abs(p.lon-xy[1])<=.005;
function isHydrofoilRoute(a,b){return near(a,ISCHIA)&&near(b,BEVERELLO)||near(b,ISCHIA)&&near(a,BEVERELLO);}
function hydrofoilPlan(config){
 if(config.mode!=='hydrofoil'||config.preset!=='shared'||!isHydrofoilRoute(config.from,config.to))throw Error('La tratta Beverello–Ischia Porto si percorre solo in aliscafo.');
 const start=config.time,end=new Date(Date.parse(start)+2700000).toISOString();
 const message='Riferimento personale: 33 km e 45 minuti indicativi. L’ora scelta non è una partenza marittima verificata: controlla l’orario della tua corsa.';
 return {...config,requestedTime:start,checkedAt:new Date().toISOString(),notice:message,options:[{
  id:'hydrofoil-reference',start,end,meters:33000,seconds:2700,complete:true,uncertain:false,cancelled:false,transfers:0,
  legs:[{mode:'FERRY',label:'Aliscafo',line:'Ischia Porto–Beverello',from:config.from.name,to:config.to.name,start,end,seconds:2700,meters:33000,timingSource:'reference'}],
  timing:{complete:true,status:'estimated',walkingSeconds:0,waitingSeconds:0,initialWaitSeconds:0,transferWaitSeconds:0,aboardSeconds:2700,totalSeconds:2700,transfers:0,messages:[message],references:[]},
 }]};
}
export {isHydrofoilRoute,hydrofoilPlan};
