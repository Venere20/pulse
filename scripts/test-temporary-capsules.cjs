const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
(async () => {
 const db = new PGlite();
 try {
  const vars = { A:'11111111-1111-4111-8111-111111111111', B:'22222222-2222-4222-8222-222222222222', AA:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', BB:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
  let setup = fs.readFileSync('scripts/test-feature-database.cjs','utf8').match(/await db.exec\(`([\s\S]*?)`\);/)[1];
  for (const [k,v] of Object.entries(vars)) setup = setup.replaceAll('${'+k+'}',v);
  await db.exec(setup);
  for (const f of fs.readdirSync('supabase/migrations').filter(f=>f.startsWith('20261010')||f.startsWith('20261011')).sort()) await db.exec(fs.readFileSync(path.join('supabase/migrations',f),'utf8'));
  for (const f of ['20261017000000_story_photos.sql','20261018120000_capsule_story_photo_layouts.sql','20261018140000_capsule_photo_confirmation.sql','20261126194255_capsules_remove_minimum_delay.sql']) await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
  const migration = fs.existsSync('supabase/temporary-capsules.sql') ? 'supabase/temporary-capsules.sql' : path.join('supabase/migrations',fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_temporary_capsules.sql')));
  await db.exec(fs.readFileSync(migration,'utf8'));
  const login = uid => db.exec(`reset role;set role authenticated;set request.jwt.claim.sub='${uid}';`);
  const one = async (q,args=[]) => (await db.query(q,args)).rows[0];
  const create = async (temporary=true,kind='manual',withPhoto=false) => {
   await login(vars.AA);
   const id = (await one('select create_capsule_draft() as id')).id, photo=id+'/photo.jpg';
   if (withPhoto) {
    await db.query('select reserve_capsule_photo($1,$2)',[id,photo]);
    await db.query("insert into storage.objects(bucket_id,name)values('capsules',$1)",[photo]);
   }
   await db.query("select seal_capsule_v4($1,'Sorpresa',$2,case when $2='date' then now()+interval '1 day' end,null,null,'Solo una volta',$3,'{}',false,$4)",[id,kind,withPhoto?[photo]:[],temporary]);
   return {id,photo};
  };
  const consume = (id,manual=true,photos=[]) => one('select consume_temporary_capsule($1,$2,$3) as content',[id,manual,photos]);
  const {id,photo} = await create(true,'manual',true);
  assert.equal((await one('select is_ephemeral from time_capsules where id=$1',[id])).is_ephemeral,true);
  assert.equal((await one('select body from capsule_contents where capsule_id=$1',[id])).body,'Solo una volta','Author preview is retained');
  await assert.rejects(consume(id,true,[photo]),/non disponibile/,'Author cannot consume own capsule');
  await login(vars.BB);
  assert.equal((await db.query('select * from capsule_contents where capsule_id=$1',[id])).rows.length,0,'Direct recipient read is blocked');
  assert.equal((await db.query("select * from storage.objects where bucket_id='capsules'")).rows.length,0,'Recipient cannot sign temporary photos directly');
  await assert.rejects(db.query('select open_capsule($1,true)',[id]),/Aggiorna Pulse/,'Old readers cannot bypass one-time reading');
  await assert.rejects(consume(id,false,[photo]),/ancora sigillata/);
  await assert.rejects(consume(id,true,[]),/cambiata/,'Concurrent photo edit does not consume capsule');
  assert.deepEqual((await one('select temporary_capsule_paths($1,true) as paths',[id])).paths,[photo]);
  const result = await consume(id,true,[photo]);
  assert.equal(result.content.body,'Solo una volta'); assert.deepEqual(result.content.photo_paths,[photo]);
  assert.equal((await db.query('select * from time_capsules where id=$1',[id])).rows.length,0);
  assert.equal((await db.query('select * from capsule_contents where capsule_id=$1',[id])).rows.length,0);
  await assert.rejects(consume(id,true,[photo]),/non disponibile/,'Second read rejected');
  await login(vars.AA);
  assert.equal((await db.query('select * from time_capsules where id=$1',[id])).rows.length,0,'Also disappears for author');
  await db.exec('reset role');
  assert.equal((await one('select not_before>now()+interval \'59 minutes\' as delayed from capsule_cleanup where path=$1',[photo])).delayed,true);
  assert.equal((await one('select count(*)::int as n from capsule_photo_uploads where capsule_id=$1',[id])).n,0,'Reservations cascade');
  const future = await create(true,'date'); await login(vars.BB);
  await assert.rejects(consume(future.id,true),/ancora sigillata/,'Manual flag cannot bypass a date');
  await db.exec('reset role'); await db.query("update time_capsules set unlock_at=now()-interval '1 second' where id=$1",[future.id]);
  await login(vars.BB);
  const concurrent = await Promise.allSettled([consume(future.id),consume(future.id)]);
  assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1,'Only one concurrent reader wins');
  const normal = await create(false); await login(vars.BB);
  await assert.rejects(consume(normal.id),/non disponibile/);
  await db.query('select open_capsule($1,true)',[normal.id]); await db.query('select open_capsule($1,true)',[normal.id]);
  assert.equal((await one('select body from capsule_contents where capsule_id=$1',[normal.id])).body,'Solo una volta','Ordinary capsules remain rereadable');
  await db.exec('reset role');
  // Keep the worker batching implementation real; isolate unrelated jobs and authentication fixtures.
  await db.exec("create or replace function public.verify_push_secret(text) returns boolean language sql as $$select $1='test'$$; create or replace function public.process_feature_jobs() returns void language plpgsql as $$begin return;end$$;");
  const batch = (await one("select feature_worker_batch('test') as data")).data;
  assert.equal(batch.cleanup.some(row=>row.path===photo),false,'Worker cannot remove photos while reader is active');
  await db.query("update capsule_cleanup set not_before=now()-interval '1 second' where path=$1",[photo]);
  assert.equal((await one("select feature_worker_batch('test') as data")).data.cleanup.some(row=>row.path===photo),true,'Photos become eligible for cleanup');
  assert.equal((await one("select has_function_privilege('anon','consume_temporary_capsule(uuid,boolean,text[])','execute') as allowed")).allowed,false);
  assert.equal((await one("select has_function_privilege('authenticated','feature_worker_batch(text,text)','execute') as allowed")).allowed,false);
  await db.exec("set role anon"); await assert.rejects(consume(normal.id));
  console.log('PASS temporary capsules: atomic consumption, duplicate/concurrent reads, private text/photos, author preview, unlock conditions, legacy readers, normal rereading, photo grace/cleanup and restricted privileges.');
 } finally { await db.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
