begin;

-- Allow any future opening time, without a ten-minute waiting period.
-- Updating the shared implementation also covers existing v2/v3 clients.
create or replace function public.seal_capsule(p_id uuid,p_label text,p_kind text,p_unlock_at timestamptz,p_visit uuid,p_hint text,p_body text,p_notify boolean default false) returns void
language plpgsql security definer set search_path=public as $$
declare me uuid:=public.my_profile_id(); c public.time_capsules; paths text[]; path text; vid uuid;
begin
 select * into c from public.time_capsules where id=p_id for update;
 if c.author_id is distinct from me or public.capsule_is_open(p_id) then raise exception 'Capsula non modificabile'; end if;
 if c.created_at<now()-interval '24 hours' and c.status='draft' then raise exception 'Bozza scaduta'; end if;
 select photo_paths into paths from public.capsule_contents where capsule_id=p_id;
 if nullif(btrim(p_body),'') is null and cardinality(paths)=0 then raise exception 'Aggiungi testo o una foto'; end if;
 foreach path in array paths loop
  if not exists(select 1 from storage.objects where bucket_id='capsules' and name=path) then raise exception 'Caricamento foto incompleto'; end if;
 end loop;
 if p_kind='date' then
  if p_unlock_at is null or p_unlock_at<=now() then raise exception 'Scegli una data e un orario futuri'; end if;
 elsif p_kind='visit' then
  if p_visit is null or public.visit_start_at(p_visit) is null or public.visit_start_at(p_visit)<=now() then raise exception 'Scegli un incontro futuro'; end if;vid:=p_visit;
 elsif p_kind='next_visit' then
  select id into vid from public.visits where public.visit_start_at(id)>now() and coalesce(status,'planned')<>'concluded' order by start_date limit 1;
 elsif p_kind<>'manual' or p_kind is null then raise exception 'Condizione non valida'; end if;
 update public.capsule_contents set body=nullif(btrim(p_body),''),updated_at=now() where capsule_id=p_id;
 update public.time_capsules set label=nullif(btrim(p_label),''),unlock_kind=p_kind,unlock_at=case when p_kind='date' then p_unlock_at end,visit_id=vid,manual_hint=nullif(btrim(p_hint),''),has_text=nullif(btrim(p_body),'') is not null,status='sealed',updated_at=now()where id=p_id;
 if p_notify and c.status='draft' then perform public.queue_feature_notification(c.recipient_id,'🎁 Una capsula per te','Il partner ti ha lasciato una sorpresa.','capsule','/capsule'); end if;
end $$;

commit;

