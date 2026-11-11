begin;
create or replace function public.valid_canvas_erasures(p jsonb) returns boolean
language plpgsql immutable set search_path=public as $f$
declare v jsonb;i integer:=0;
begin
 if jsonb_typeof(p) is distinct from 'array' then return false;end if;
 if jsonb_array_length(p)>5120 or jsonb_array_length(p)%5<>0 then return false;end if;
 for v in select value from jsonb_array_elements(p) loop
  if jsonb_typeof(v) is distinct from 'number' then return false;end if;
  if i%5=4 then if v::text::numeric not between 1 and 40 then return false;end if;
  elsif v::text::numeric not between 0 and 1000 then return false;end if;
  i:=i+1;
 end loop;return true;
end $f$;
-- Compact only exact containment or collinear overlapping sweeps. No new pixels erased.
create or replace function public.canvas_cut_contains(a jsonb,b jsonb) returns boolean
language plpgsql immutable set search_path=public as $$
declare dx double precision:=(a->>2)::float8-(a->>0)::float8;dy double precision:=(a->>3)::float8-(a->>1)::float8;
 len double precision:=dx*dx+dy*dy;t double precision;x double precision;y double precision;i integer;reach double precision:=(a->>4)::float8-(b->>4)::float8;
begin
 if reach<0 then return false;end if;
 foreach i in array array[0,2]loop
  x:=(b->>i)::float8-(a->>0)::float8;y:=(b->>(i+1))::float8-(a->>1)::float8;
  t:=case when len=0 then 0 else greatest(0,least(1,(x*dx+y*dy)/len))end;
  if sqrt(power(x-t*dx,2)+power(y-t*dy,2))>reach+1e-9 then return false;end if;
 end loop;return true;
end $$;
create or replace function public.canvas_join_cuts(a jsonb,b jsonb)returns jsonb
language plpgsql immutable set search_path=public as $$
declare dx float8:=(a->>2)::float8-(a->>0)::float8;dy float8:=(a->>3)::float8-(a->>1)::float8;len float8:=dx*dx+dy*dy;p float8;q float8;first_point jsonb;last_point jsonb;
begin
 if a->4<>b->4 or len=0 then return null;end if;
 if abs(dx*((b->>1)::float8-(a->>1)::float8)-dy*((b->>0)::float8-(a->>0)::float8))>1e-9 or abs(dx*((b->>3)::float8-(a->>1)::float8)-dy*((b->>2)::float8-(a->>0)::float8))>1e-9 then return null;end if;
 p:=(((b->>0)::float8-(a->>0)::float8)*dx+((b->>1)::float8-(a->>1)::float8)*dy)/len;
 q:=(((b->>2)::float8-(a->>0)::float8)*dx+((b->>3)::float8-(a->>1)::float8)*dy)/len;
 if greatest(p,q)<0 or least(p,q)>1 then return null;end if;
 first_point:=case when least(p,q)<0 then case when p<q then jsonb_build_array(b->0,b->1)else jsonb_build_array(b->2,b->3)end else jsonb_build_array(a->0,a->1)end;
 last_point:=case when greatest(p,q)>1 then case when p>q then jsonb_build_array(b->0,b->1)else jsonb_build_array(b->2,b->3)end else jsonb_build_array(a->2,a->3)end;
 return first_point||last_point||jsonb_build_array(a->4);
end $$;
create or replace function public.merge_canvas_erasures(a jsonb,b jsonb) returns jsonb
language plpgsql immutable set search_path=public as $$
declare result jsonb:='[]';all_cuts jsonb:=a||b;part jsonb;old_cut jsonb;joined jsonb;i integer:=0;j integer;covered boolean;
begin
 if not public.valid_canvas_erasures(a)or not public.valid_canvas_erasures(b)then raise exception 'Cancellazione non valida';end if;
 while i<jsonb_array_length(all_cuts)loop
  part:=jsonb_build_array(all_cuts->i,all_cuts->(i+1),all_cuts->(i+2),all_cuts->(i+3),all_cuts->(i+4));covered:=false;j:=0;
  while j<jsonb_array_length(result)loop
   old_cut:=jsonb_build_array(result->j,result->(j+1),result->(j+2),result->(j+3),result->(j+4));
   if public.canvas_cut_contains(old_cut,part)then covered:=true;exit;end if;
   joined:=public.canvas_join_cuts(old_cut,part);
   if public.canvas_cut_contains(part,old_cut)or joined is not null then
    select coalesce(jsonb_agg(value order by ord),'[]')into result from jsonb_array_elements(result)with ordinality t(value,ord)where ord not between j+1 and j+5;
    if joined is not null then part:=joined;end if;j:=0;
   else j:=j+5;end if;
  end loop;
  if not covered then result:=result||part;end if;i:=i+5;
 end loop;
 if jsonb_array_length(result)>5120 then raise exception 'Limite cancellazioni raggiunto per questo tratto';end if;return result;
end $$;
revoke all on function public.canvas_cut_contains(jsonb,jsonb),public.canvas_join_cuts(jsonb,jsonb)from public,anon;
grant execute on function public.canvas_cut_contains(jsonb,jsonb),public.canvas_join_cuts(jsonb,jsonb)to authenticated;
commit;
