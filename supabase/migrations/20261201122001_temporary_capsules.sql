begin;
alter table public.time_capsules add column is_ephemeral boolean not null default false;
alter table public.capsule_cleanup add column not_before timestamptz not null default now();

-- Existing capsules and older clients retain their original behaviour.
create function public.seal_capsule_v4(p_id uuid,p_label text,p_kind text,p_unlock_at timestamptz,p_visit uuid,p_hint text,p_body text,p_paths text[],p_photo_settings jsonb,p_notify boolean default false,p_ephemeral boolean default false) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform public.seal_capsule_v3(p_id,p_label,p_kind,p_unlock_at,p_visit,p_hint,p_body,p_paths,p_photo_settings,p_notify);
 update public.time_capsules set is_ephemeral=coalesce(p_ephemeral,false) where id=p_id;
end $$;

-- Content and photo signing for a temporary capsule must go through its one-time reader.
alter policy capsule_content_read on public.capsule_contents using(exists(
 select 1 from public.time_capsules c where c.id=capsule_id and
 (c.author_id=public.my_profile_id() or (not c.is_ephemeral and c.recipient_id=public.my_profile_id() and public.capsule_is_open(c.id)))
));
create or replace function public.capsule_storage_access(p_path text,p_write boolean) returns boolean
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare c public.time_capsules;cid text:=split_part(p_path,'/',1);me uuid;
begin
 if cid!~'^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'then return false;end if;
 me:=public.my_profile_id();select * into c from public.time_capsules where id=cid::uuid;
 if p_write then return c.author_id=me and not public.capsule_is_open(c.id) and(
  exists(select 1 from public.capsule_contents where capsule_id=c.id and p_path=any(photo_paths)) or
  exists(select 1 from public.capsule_photo_uploads where capsule_id=c.id and path=p_path and created_at>now()-interval'24 hours'));end if;
 return c.author_id=me or(not c.is_ephemeral and c.recipient_id=me and public.capsule_is_open(c.id)
  and exists(select 1 from public.capsule_contents where capsule_id=c.id and p_path=any(photo_paths)));
end $$;

create or replace function public.open_capsule(p_id uuid,p_unlock_manual boolean default false) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare me uuid:=public.my_profile_id();c public.time_capsules;
begin
 select * into c from public.time_capsules where id=p_id for update;
 if me is null or c.recipient_id is distinct from me or c.status='draft' then raise exception 'Capsula non disponibile';end if;
 if c.is_ephemeral then raise exception 'Aggiorna Pulse per aprire questa capsula temporanea';end if;
 if p_unlock_manual and c.unlock_kind='manual' then
  update public.time_capsules set status='open',opened_at=coalesce(opened_at,now()) where id=p_id;
 elsif not public.capsule_is_open(p_id) then raise exception 'Capsula ancora sigillata';end if;
 update public.time_capsules set status='open',opened_at=coalesce(opened_at,now()),read_at=coalesce(read_at,now()),updated_at=now() where id=p_id;
 if c.read_at is null then perform public.queue_feature_notification(c.author_id,'Capsula letta','Il partner ha aperto la tua capsula.','capsule','/capsule');end if;
end $$;

-- Only the recipient can prepare an eligible capsule. This returns no message or image URL.
create function public.temporary_capsule_paths(p_id uuid,p_unlock_manual boolean default false) returns text[]
language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.time_capsules;paths text[];me uuid:=public.my_profile_id();
begin
 select * into c from public.time_capsules where id=p_id;
 if me is null or c.recipient_id is distinct from me or not c.is_ephemeral or c.status='draft' then raise exception 'Capsula non disponibile';end if;
 if not (c.unlock_kind='manual' and p_unlock_manual is true) and not public.capsule_is_open(p_id) then raise exception 'Capsula ancora sigillata';end if;
 select photo_paths into paths from public.capsule_contents where capsule_id=p_id;
 return paths;
end $$;

create function public.consume_temporary_capsule(p_id uuid,p_unlock_manual boolean default false,p_expected_paths text[] default '{}') returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.time_capsules;paths text[];content jsonb;
begin
 select * into c from public.time_capsules where id=p_id for update;
 paths:=public.temporary_capsule_paths(p_id,p_unlock_manual);
 if paths is distinct from p_expected_paths then raise exception 'La capsula è cambiata. Riprova ad aprirla';end if;
 select to_jsonb(cc) into content from public.capsule_contents cc where capsule_id=p_id;
 if content is null then raise exception 'Capsula non disponibile';end if;
 -- Keep already signed photos alive for the current reading; ordinary RLS loses access immediately.
 insert into public.capsule_cleanup(path,not_before)
 select name,now()+interval '1 hour' from storage.objects where bucket_id='capsules' and name like p_id||'/%'
 on conflict(path) do update set not_before=greatest(public.capsule_cleanup.not_before,excluded.not_before);
 perform public.queue_feature_notification(c.author_id,'Capsula temporanea aperta','Il partner ha letto la tua capsula temporanea.','capsule','/capsule');
 delete from public.time_capsules where id=p_id;
 return content;
end $$;

-- The existing worker respects the reading grace period before deleting private photos.
create or replace function public.feature_worker_batch(p_secret text,p_mode text default 'dispatch') returns jsonb
language plpgsql set search_path='' as $$
declare jobs jsonb;receipts jsonb;cleanup jsonb;heartbeat timestamptz;
begin
 if public.verify_push_secret(p_secret) is distinct from true then return jsonb_build_object('authorized',false);end if;
 if p_mode='health' then
  select checked_at into heartbeat from public.feature_heartbeat where id=true;
  return jsonb_build_object('authorized',true,'checked_at',heartbeat);
 end if;
 if p_mode is distinct from 'dispatch' then raise exception 'Invalid worker mode';end if;
 perform public.process_feature_jobs();
 select coalesce(jsonb_agg(to_jsonb(j)),'[]'::jsonb) into jobs from public.claim_feature_notifications() j;
 select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) into receipts from(
  select ticket_id,user_id,token from public.feature_push_receipts where checked_at is null and created_at<now()-interval '15 minutes'
  order by created_at,ticket_id limit 100
 ) r;
 select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into cleanup from(
  select path from public.capsule_cleanup where not_before<=now() order by created_at,path limit 50
 ) c;
 return jsonb_build_object('authorized',true,'jobs',jobs,'receipts',receipts,'cleanup',cleanup);
end $$;
revoke all on function public.feature_worker_batch(text,text) from public,anon,authenticated;
grant execute on function public.feature_worker_batch(text,text) to service_role;
revoke all on function public.seal_capsule_v4(uuid,text,text,timestamptz,uuid,text,text,text[],jsonb,boolean,boolean),public.temporary_capsule_paths(uuid,boolean),public.consume_temporary_capsule(uuid,boolean,text[]) from public,anon;
grant execute on function public.seal_capsule_v4(uuid,text,text,timestamptz,uuid,text,text,text[],jsonb,boolean,boolean),public.temporary_capsule_paths(uuid,boolean),public.consume_temporary_capsule(uuid,boolean,text[]) to authenticated;
commit;
