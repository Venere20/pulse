begin;
alter table public.visits add column journey_diary jsonb not null default '[]'::jsonb;
alter table public.visits add constraint journey_diary_bounded check(jsonb_typeof(journey_diary)='array' and jsonb_array_length(journey_diary)<=40 and octet_length(journey_diary::text)<=256000);

create function public.valid_journey_diary_record(r jsonb) returns boolean
language plpgsql immutable set search_path=public as $$
declare p jsonb;s jsonb;n numeric;d date;
begin
 if jsonb_typeof(r)is distinct from 'object' or octet_length(r::text)>64000 or r->>'version'is distinct from '1'
 or not coalesce(r->>'day'~'^\d{4}-\d{2}-\d{2}$',false)or not coalesce(r->>'hour'~'^([01]\d|2[0-3]):[0-5]\d$',false)
 or not coalesce(r->>'direction'in('out','back'),false)or jsonb_typeof(r->'island')is distinct from 'boolean'
 or jsonb_typeof(r->'points')is distinct from 'array'or jsonb_typeof(r->'stages')is distinct from 'array'
 or jsonb_typeof(r->'participants')is distinct from 'array'or jsonb_array_length(r->'participants')not between 1 and 2
 or jsonb_typeof(r->'leg_ids')is distinct from 'array'or jsonb_array_length(r->'leg_ids')not between 1 and 40
 or jsonb_array_length(r->'points')not between 2 and 30 or jsonb_array_length(r->'stages')<>jsonb_array_length(r->'points')-1 then return false;end if;
 d:=(r->>'day')::date;if to_char(d,'YYYY-MM-DD')<>r->>'day'then return false;end if;
 for p in select value from jsonb_array_elements(r->'points')loop
  if coalesce(length(p->>'name'),0)not between 1 and 120 or jsonb_typeof(p->'lat')is distinct from 'number'or jsonb_typeof(p->'lon')is distinct from 'number'
   or(p->>'lat')::numeric not between -90 and 90 or(p->>'lon')::numeric not between -180 and 180
   or jsonb_typeof(p->'stay')is distinct from 'number'then return false;end if;
  n:=(p->>'stay')::numeric;if n<>trunc(n)or n not between 0 and 720 then return false;end if;
 end loop;
 for s in select value from jsonb_array_elements(r->'stages')loop
  if not coalesce(s->>'mode'in('walk','train','metro','hydrofoil'),false)or jsonb_typeof(s->'option')is distinct from 'object'
   or s#>>'{option,complete}'is distinct from 'true'or s#>>'{option,uncertain}'is distinct from 'false'
   or coalesce(s#>>'{option,cancelled}','false')<>'false'
   or jsonb_typeof(s#>'{option,meters}')is distinct from 'number'or jsonb_typeof(s#>'{option,seconds}')is distinct from 'number'
   or jsonb_typeof(s#>'{option,legs}')is distinct from 'array'or jsonb_array_length(s#>'{option,legs}')>40 then return false;end if;
  n:=(s#>>'{option,meters}')::numeric;if n<>trunc(n)or n not between 0 and 30000000 then return false;end if;
  n:=(s#>>'{option,seconds}')::numeric;if n not between 0 and 10000000 then return false;end if;
  if (s#>>'{option,start}')is null or(s#>>'{option,end}')is null or(s#>>'{option,end}')::timestamptz<(s#>>'{option,start}')::timestamptz then return false;end if;
 end loop;return true;
exception when others then return false;
end $$;
revoke all on function public.valid_journey_diary_record(jsonb)from public,anon;
grant execute on function public.valid_journey_diary_record(jsonb)to authenticated;

create function public.validate_visit_journey_diary()returns trigger language plpgsql set search_path=public as $$
declare r jsonb;pid text;keys text[]:='{}';people text[];expected_key text;
begin
 if jsonb_typeof(new.journey_diary)is distinct from 'array'or jsonb_array_length(new.journey_diary)>40 or octet_length(new.journey_diary::text)>256000 then raise exception 'Diario dei percorsi non valido';end if;
 for r in select value from jsonb_array_elements(new.journey_diary)loop
  if not public.valid_journey_diary_record(r)then raise exception 'Ricordo del percorso non valido';end if;
  people:='{}';for pid in select jsonb_array_elements_text(r->'participants')loop
   if pid=any(people)or not exists(select 1 from public.users where id::text=pid)then raise exception 'Partecipanti non validi';end if;people:=array_append(people,pid);
  end loop;
  expected_key:=(case when cardinality(people)=2 then 'shared'else people[1]end)||':'||(r->>'direction')||':'||(r->>'day');
  if r->>'key'is distinct from expected_key or expected_key=any(keys)then raise exception 'Giornata del percorso duplicata o non valida';end if;keys:=array_append(keys,expected_key);
 end loop;return new;
end $$;
revoke all on function public.validate_visit_journey_diary()from public,anon,authenticated;
create trigger validate_visit_journey_diary before insert or update of journey_diary on public.visits for each row execute function public.validate_visit_journey_diary();

-- RLS and the row lock cover the distance plan and its diary together.
create function public.save_visit_journey_diary(p_visit uuid,p_participants text[],p_direction text,p_expected jsonb,p_legs jsonb,p_record jsonb,p_expected_record jsonb)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v public.visits;old_record jsonb;current_record jsonb;key text;target_ids text[];actual jsonb;expected jsonb;kept jsonb;records jsonb;leg jsonb;ids jsonb;stage jsonb;i integer;extra integer;offset_i integer;
begin
 if public.my_profile_id()is null or not public.is_couple_member()then raise exception 'Accesso non consentito';end if;
 if not public.valid_journey_diary_record(p_record)or jsonb_typeof(p_expected)is distinct from 'array'or jsonb_typeof(p_legs)is distinct from 'array'or jsonb_array_length(p_legs)not between 1 and 40
  or p_participants is null or cardinality(p_participants)not between 1 and 2 or array_position(p_participants,null)is not null
  or cardinality(p_participants)<>(select count(distinct x)from unnest(p_participants)x)
  or p_direction is null or p_direction not in('out','back')then raise exception 'Ricordo del percorso non valido';end if;
 key:=(case when cardinality(p_participants)=2 then 'shared'else p_participants[1]end)||':'||p_direction||':'||(p_record->>'day');
 if p_record->>'key'is distinct from key or p_record->>'direction'is distinct from p_direction or not(p_record->'participants' @>to_jsonb(p_participants)and p_record->'participants'<@to_jsonb(p_participants))then raise exception 'Gruppo non valido';end if;
 select coalesce(jsonb_agg(value->'id'order by ord),'[]')into ids from jsonb_array_elements(p_legs)with ordinality t(value,ord);
 if p_record->'leg_ids'is distinct from ids then raise exception 'Tratte del ricordo non coerenti';end if;
 extra:=jsonb_array_length(p_legs)-jsonb_array_length(p_record->'stages');
 if extra not in(0,1)or(extra=1 and p_record->>'island'<>'true')then raise exception 'Tratte del ricordo non coerenti';end if;
 offset_i:=case when extra=1 and p_direction='out'then 1 else 0 end;
 if extra=1 then
  leg:=p_legs->(case when p_direction='out'then 0 else jsonb_array_length(p_legs)-1 end);
  if leg->>'mode'is distinct from 'Aliscafo'or leg->>'source'is distinct from 'reference'or(leg->>'distance_m')::numeric<>33000 then raise exception 'Riferimento marittimo non valido';end if;
 end if;
 for i in 0..jsonb_array_length(p_record->'stages')-1 loop
  stage:=p_record->'stages'->i;leg:=p_legs->(i+offset_i);
  if (leg->>'distance_m')::numeric is distinct from(stage#>>'{option,meters}')::numeric
   or leg->>'mode'is distinct from(case stage->>'mode'when 'walk'then 'Cammino'when 'train'then 'Treno'when 'metro'then 'Metro'else 'Aliscafo'end)
   or leg->>'from'is distinct from(p_record->'points'->i->>'name')or leg->>'to'is distinct from(p_record->'points'->(i+1)->>'name')then raise exception 'Tratte del ricordo non coerenti';end if;
 end loop;
 for leg in select value from jsonb_array_elements(p_legs)loop
  if leg->>'direction'is distinct from p_direction or not coalesce(leg->'participants' @>to_jsonb(p_participants)and leg->'participants'<@to_jsonb(p_participants),false)then raise exception 'Tratta estranea al gruppo';end if;
 end loop;
 select * into v from public.visits where id=p_visit for update;if not found then raise exception 'Incontro non disponibile';end if;
 select value into old_record from jsonb_array_elements(v.journey_diary)where value->>'key'=key;
 if coalesce(old_record,'null')is distinct from coalesce(p_expected_record,'null')then raise exception 'Questa giornata è cambiata su un altro dispositivo. Riapri il percorso prima di salvare.'using errcode='40001';end if;
 if old_record is not null then
  select array_agg(value)into target_ids from jsonb_array_elements_text(old_record->'leg_ids');
  if exists(select 1 from unnest(target_ids)target_id where not exists(select 1 from jsonb_array_elements(coalesce(v.journey_plan->'legs','[]'))l where l->>'id'=target_id))then
   raise exception 'Le distanze sono state modificate separatamente: il ricordo resta conservato. Riapri il percorso e verifica i chilometri.'using errcode='40001';end if;
 elsif not exists(select 1 from jsonb_array_elements(v.journey_diary)r where r->>'direction'=p_direction and r->'participants' @>to_jsonb(p_participants)and r->'participants'<@to_jsonb(p_participants))then
  select array_agg(value->>'id')into target_ids from jsonb_array_elements(coalesce(v.journey_plan->'legs','[]'))where value->>'direction'=p_direction and value->'participants' @>to_jsonb(p_participants)and value->'participants'<@to_jsonb(p_participants);
 end if;
 target_ids:=coalesce(target_ids,'{}');
 select coalesce(jsonb_agg(value order by ord),'[]')into actual from jsonb_array_elements(coalesce(v.journey_plan->'legs','[]'))with ordinality t(value,ord)where value->>'id'=any(target_ids);
 select coalesce(jsonb_agg(value order by ord),'[]')into expected from jsonb_array_elements(p_expected)with ordinality t(value,ord)where value->>'id'=any(target_ids);
 if actual is distinct from expected then raise exception 'Questo percorso è cambiato su un altro dispositivo. Riaprilo prima di salvare.'using errcode='40001';end if;
 select coalesce(jsonb_agg(value order by ord),'[]')into kept from jsonb_array_elements(coalesce(v.journey_plan->'legs','[]'))with ordinality t(value,ord)where not(value->>'id'=any(target_ids));
 current_record:=p_record||jsonb_build_object('saved_at',now());
 select coalesce(jsonb_agg(value order by ord),'[]')into records from jsonb_array_elements(v.journey_diary)with ordinality t(value,ord)where value->>'key'<>key;
 update public.visits set journey_plan=jsonb_build_object('version',1,'counting','shared-once','legs',kept||p_legs),journey_diary=records||jsonb_build_array(current_record)where id=p_visit;
 if not found then raise exception 'Salvataggio non consentito';end if;return current_record;
end $$;
revoke all on function public.save_visit_journey_diary(uuid,text[],text,jsonb,jsonb,jsonb,jsonb)from public,anon;
grant execute on function public.save_visit_journey_diary(uuid,text[],text,jsonb,jsonb,jsonb,jsonb)to authenticated;
commit;
