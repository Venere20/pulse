const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');const{PGlite}=require('@electric-sql/pglite');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',AA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',BB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
(async()=>{const db=new PGlite();try{
 let setup=fs.readFileSync('scripts/test-feature-database.cjs','utf8').match(/await db.exec\(`([\s\S]*?)`\);/)[1];for(const[k,v]of Object.entries({A,B,AA,BB}))setup=setup.replaceAll('${'+k+'}',v);await db.exec(setup);
 for(const f of fs.readdirSync('supabase/migrations').filter(f=>f.startsWith('20261010')||f.startsWith('20261011')).sort())await db.exec(fs.readFileSync(path.join('supabase/migrations',f),'utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261017130000_persistent_canvas.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261025172805_canvas_expanded_palette.sql','utf8'));

 await db.exec('alter table visits add column memory_photos text[],add column memory_notes text;');
 const migrate=prefix=>db.exec(fs.readFileSync('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(f=>f.startsWith(prefix)),'utf8'));
 for(const prefix of ['20261013100000','20261013110000','20261013140000','20261026131412','20261017200000','20261017210000','20261026132245','20261030091331','20261030191649','20261031004135'])await migrate(prefix);
 const draw=rows=>db.query('select public.save_canvas($1::jsonb)',[JSON.stringify(rows)]);
 const strokes=Array.from({length:150},(_,i)=>({id:A+':'+i,author:A,color:'#FF4D85',width:6,brush:'ink',points:Array(100).fill(10),ephemeral:false}));
 const login=()=>db.exec(`set role authenticated;set request.jwt.claim.sub='${AA}';`);
 await login();await draw(strokes.slice(0,60));await db.exec('reset role');
 await migrate('20261215230000');
 const photos=Array.from({length:10},(_,i)=>'p'+i);
 const settings=Object.fromEntries(photos.map(p=>[p,{mode:'fixed',crop:{x:0,y:0,width:1,height:1}}]));
 await db.query('insert into visits(id,memory_photos,memory_photo_settings)values($1,$2,$3)',[A,photos,settings]);
 await assert.rejects(db.query('update visits set memory_photos=$1 where id=$2',[[...photos,'p11'],A]),/Massimo 10/);
 await login();await draw(strokes);
 assert.equal((await db.query('select count(*)::int n from canvas_drawings')).rows[0].n,2);
 await assert.rejects(draw([...strokes,strokes[0]]),/Disegno/);
 await assert.rejects(draw([{...strokes[0],points:Array(15002).fill(10)}]),/7500/);
 const put=s=>db.query("select public.apply_canvas_board(1,'put',$1,null)",[s]);
 await put({...strokes[0],points:Array(15000).fill(10)});
 await assert.rejects(put(strokes[1]),/7500/);
 console.log('PASS migration, legacy drawing, photo trigger, gallery and live canvas');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message,e.where);process.exitCode=1});
