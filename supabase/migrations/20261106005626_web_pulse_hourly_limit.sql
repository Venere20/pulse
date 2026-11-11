alter table public.pulse_logs add column web_sent_at timestamptz;

create index pulse_logs_web_sender_time_idx
  on public.pulse_logs (sender_id, web_sent_at desc)
  where web_sent_at is not null;

create function public.limit_web_pulse_hourly() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  origin text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'origin';
  sent_at timestamptz;
begin
  -- The PWA posts across origins. Native fetch and server-side imports omit Origin.
  new.web_sent_at := null;
  if current_user <> 'authenticated' or origin is null or origin !~ '^https?://' then
    return new;
  end if;

  if new.sender_id is null or new.sender_id is distinct from public.my_profile_id() then
    raise exception using errcode = '42501', message = 'Mittente del Pulse non valido.';
  end if;

  -- Serialize concurrent web sends from the same profile across tabs and devices.
  perform pg_advisory_xact_lock(hashtextextended('pulse-web:' || new.sender_id::text, 0));
  sent_at := clock_timestamp();
  if exists (
    select 1
    from public.pulse_logs
    where sender_id = new.sender_id and web_sent_at > sent_at - interval '1 hour'
    order by web_sent_at desc
    offset 1 limit 1
  ) then
    raise exception using errcode = 'PT429',
      message = 'Hai già inviato due Pulse dalla web app nell’ultima ora. Riprova più tardi.';
  end if;

  new.web_sent_at := sent_at;
  return new;
end;
$$;

revoke all on function public.limit_web_pulse_hourly() from public, anon, authenticated;

create trigger pulse_web_hourly_limit
  before insert on public.pulse_logs
  for each row execute function public.limit_web_pulse_hourly();
