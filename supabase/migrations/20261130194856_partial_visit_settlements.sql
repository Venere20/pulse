create or replace function public.register_visit_settlement(p_visit uuid, p_amount numeric, p_expected_net numeric)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
 me uuid := public.my_profile_id(); partner uuid := public.partner_profile_id();
 v public.visits; total numeric; paid numeric; sent numeric; received numeric; net numeric; result uuid;
begin
 if partner is null or not public.is_couple_member() then raise exception 'Accesso non consentito'; end if;
 if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount<=0 or p_amount<>round(p_amount,2) then
  raise exception 'Importo non valido: usa al massimo due decimali'; end if;
 select * into v from public.visits where id=p_visit for update;
 if not found then raise exception 'Incontro non disponibile'; end if;
 select coalesce(sum(amount),0),coalesce(sum(amount)filter(where paid_by=me),0) into total,paid
 from public.trip_expenses where visit_id=p_visit or (visit_id is null and date between (v.start_date at time zone 'UTC')::date and (v.end_date at time zone 'UTC')::date);
 select coalesce(sum(amount)filter(where from_user_id=me),0),coalesce(sum(amount)filter(where to_user_id=me),0) into sent,received
 from public.settlements where visit_id=p_visit;
 -- Match client Math.round, including half-cent balances.
 net:=floor((paid-total/2+sent-received)*100+0.5)/100;
 if p_expected_net is null or p_expected_net is distinct from net then raise exception 'Il saldo è cambiato. Aggiorna le spese e riprova.'; end if;
 if net=0 or p_amount>abs(net) then raise exception 'Importo superiore al saldo residuo'; end if;
 insert into public.settlements(visit_id,from_user_id,to_user_id,amount)
 values(p_visit,case when net<0 then me else partner end,case when net<0 then partner else me end,p_amount)
 returning id into result;
 return result;
end $$;
revoke all on function public.register_visit_settlement(uuid,numeric,numeric) from public,anon;
grant execute on function public.register_visit_settlement(uuid,numeric,numeric) to authenticated;
