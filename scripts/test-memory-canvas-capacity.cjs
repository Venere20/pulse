// Run with Node 22.13+ from the project root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const canvas = 'src/features/canvas/';
const modules = {};
function load(path, names) {
  const js = stripTypeScriptTypes(fs.readFileSync(path, 'utf8'))
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
  Object.assign(modules, Function(...Object.keys(modules), js + '\nreturn {' + names + '}')(...Object.values(modules)));
}
load(canvas+'protocol.ts', 'canvasColors,MAX_CANVAS_STROKES,MAX_CANVAS_POINTS,validErasures,validCanvasPacket,pathForStroke');
load(canvas+'tools.ts', 'strokeAtPoint');
load(canvas+'eraser.ts', 'appendErasures,eraserPath');
load(canvas+'persistentBoard.ts', 'validBoardSnapshot,createPersistentBoard');
load('src/services/memoryBatch.ts', 'MAX_MEMORY_PHOTOS,uploadMemoryBatch,movePhoto');
const {validBoardSnapshot, validCanvasPacket, createPersistentBoard, uploadMemoryBatch, movePhoto} = modules;
const stroke = (i,n=50) => ({ id:'a:'+i,author:'a',color:'#FF4D85',brush:'ink',width:3,ephemeral:false,points:Array.from({length:2*n},(_,j)=>(j+i)%1001) });
const rows = Array.from({length:150},(_,i)=>stroke(i));
const board = strokes => ({id:1,epoch:1,revision:1,strokes,deleted_ids:[]});
const valid = strokes => validBoardSnapshot(board(strokes),['a','b']);
assert(valid(rows));
assert(valid(rows.slice(0,60)));
assert(!valid(Array.from({length:151},(_,i)=>stroke(i,1))));
assert(valid([stroke(0,7500)]));
assert(!valid([stroke(0,7501)]));
assert(!valid([stroke(0,51),...rows.slice(1)]));
assert(!valid([{...stroke(1),author:'c'}]));
const packet = {v:1,session:'12345678',seq:1,kind:'stroke',...stroke(0,1)};
assert(validCanvasPacket({...packet,offset:14998},['a']));
assert(!validCanvasPacket({...packet,offset:15000},['a']));
assert(!validCanvasPacket({...packet,offset:0,points:[-1,2]},['a']));
assert(validCanvasPacket({...packet,kind:'clear',ids:rows.map(s=>s.id)},['a']));
assert(!validCanvasPacket({...packet,kind:'clear',ids:[...rows.map(s=>s.id),'a:151']},['a']));
async function main(){
  let writes=0, raw=null;
  const store={getItem:()=>raw,setItem:(_,s)=>{writes++;raw=s}};
  const client=createPersistentBoard('a','b',store,async op=>({...board([op.stroke]),revision:2}));
  client.receive(board([]));client.put(stroke(1,7500));await client.flush();
  assert.equal(writes,3); assert.equal(client.view().pending,false);
  const reopened=createPersistentBoard('a','b',store,async()=>{throw Error()});
  assert.equal(reopened.view().strokes[0].points.length,15000);
  reopened.receive(board([]));assert.equal(reopened.view().strokes.length,1);
  const previous=reopened.view().strokes[0];
  reopened.receive({...board([stroke(1,7500)]),revision:3});
  assert.equal(reopened.view().strokes[0],previous);
  reopened.receive({...board([{...stroke(1,7500),erasures:[1,2,3,4,5]}]),revision:4});
  assert.notEqual(reopened.view().strokes[0],previous);
  let live=0, peak=0;const removed=[];
  const files=Array.from({length:10},(_,i)=>String(i));
  assert.equal(modules.MAX_MEMORY_PHOTOS,10);
  await assert.rejects(uploadMemoryBatch([...files,'11'],async f=>f,()=>{},()=>true),/Massimo 10/);
  const result=await uploadMemoryBatch(files,async f=>{
    peak=Math.max(peak,++live);await new Promise(r=>setTimeout(r,Number(f)%2?1:3));live--;return f;
  },f=>removed.push(f),()=>true);
  assert.deepEqual(result,files);assert.equal(peak,2);
  assert.deepEqual(movePhoto(movePhoto(result,0,1),1,-1),files);
  assert.equal(movePhoto(result,0,-1),result);
  await assert.rejects(uploadMemoryBatch(files,async f=>{
    if(f==='2')throw Error('offline');await new Promise(r=>setTimeout(r,1));return f;
  },f=>removed.push(f),()=>true));
  assert.deepEqual(removed,['0','1','3']);
  const start=performance.now();
  for(let i=0;i<500;i++)assert(valid(rows));
  console.log('PASS canvas, persistence, uploads, rollback, reorder. Validation ms/board:',(performance.now()-start)/500);
}
main().catch(e=>{console.error(e);process.exitCode=1});

// Exercise the web paint loop with counting doubles, without a DOM or GPU.
const surface=fs.readFileSync(canvas+'Surface.web.tsx','utf8');
const paintCode=stripTypeScriptTypes(surface.slice(surface.indexOf('    const cache ='),surface.indexOf('    repaint.current =')));
let paths=0, draws=0, clears=0;
class Path { constructor(){paths++} }
const ctx={setTransform(){},save(){},restore(){},clip(){},clearRect(){clears++},stroke(){draws++}};
const element={getContext:()=>ctx,getBoundingClientRect:()=>({width:400,height:400})};
const current={current:rows};
const paint=Function('element','current','window','Path2D','pathForStroke','eraserPath',paintCode+';return paint')(
  element,current,{devicePixelRatio:2},Path,modules.pathForStroke,modules.eraserPath);
paint();paint();
assert.equal(paths,150);assert.equal(draws,300);
current.current=[{...rows[0],erasures:[1,2,3,4,5]},...rows.slice(1)];
paint();assert.equal(paths,152);
current.current=[];paint();assert.equal(clears,4);assert.equal(draws,450);
console.log('PASS web geometry cache, clipping and clear (mock canvas)');
