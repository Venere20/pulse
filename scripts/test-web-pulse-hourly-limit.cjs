const fs = require('node:fs');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');

const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const webHeaders = '{"origin":"https://coppia-1-0.pages.dev"}';

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create table pulse_logs (sender_id uuid not null, type text not null);
      create function public.my_profile_id() returns uuid language sql stable
        as $$ select nullif(current_setting('test.profile', true), '')::uuid $$;
      grant select, insert on pulse_logs to authenticated;
    `);
    await db.exec(fs.readFileSync('supabase/migrations/20261106005626_web_pulse_hourly_limit.sql', 'utf8'));
    await db.exec(`set role authenticated; set test.profile = '${a}'; set request.headers = '${webHeaders}';`);
    const send = (sender, type = 'thinking') =>
      db.query('insert into pulse_logs(sender_id, type) values ($1, $2) returning web_sent_at', [sender, type]);
    assert.ok((await send(a)).rows[0].web_sent_at);
    assert.ok((await send(a, 'urgent')).rows[0].web_sent_at);
    await assert.rejects(send(a, 'coffee'), { code: 'PT429' });
    await assert.rejects(send(b), { code: '42501' });

    await db.exec("set request.headers = '{}';");
    for (let i = 0; i < 3; i++) assert.equal((await send(a)).rows[0].web_sent_at, null);
    await db.exec(`set request.headers = '${webHeaders}'; set test.profile = '${b}';`);
    assert.ok((await send(b)).rows[0].web_sent_at);
    await db.exec(`set test.profile = '${a}';`);
    await assert.rejects(send(a), { code: 'PT429' });

    await db.exec(`reset role;
      update pulse_logs set web_sent_at = now() - interval '61 minutes'
      where sender_id = '${a}' and type = 'urgent';
      set role authenticated;`);
    assert.ok((await send(a)).rows[0].web_sent_at);
    await assert.rejects(send(a), { code: 'PT429' });
    await db.exec('reset role;');
    await db.exec(fs.readFileSync('supabase/migrations/20261106011912_remove_web_pulse_hourly_limit.sql', 'utf8'));
    await db.exec('set role authenticated;');
    for (let i = 0; i < 3; i++) assert.equal((await send(a)).rows[0].web_sent_at, null);
    console.log('PASS removing the web limit restores sends even for an account that reached its former quota.');
  } finally { await db.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
