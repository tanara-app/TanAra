-- «دارو و مکمل»: the alarm for what a member takes again and again (js/domain/doses.js).

-- The last ring sent to each device. Its own column, not a key of `sent`: that object is written whole by the
-- ten-minute run, which could then put back an older ring (or the reverse) when both run at once.
alter table public.push_subs add column if not exists dose_sent text;

-- An alarm goes at its minute, so it has its own run every minute; nothing is called while nobody has any.
select cron.schedule('tanara-doses', '* * * * *', $$
  select net.http_post(
    url := 'https://whmzjvmeyxdoqjtkukix.supabase.co/functions/v1/remind',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.app_secrets where key = 'cron_key')),
    body := '{"doses":true}'::jsonb
  )
  where exists (
    select 1 from public.profile p join public.push_subs s on s.user_id = p.user_id
    where jsonb_typeof(p.data #> '{doses,list}') = 'array' and p.data #> '{doses,list}' <> '[]'::jsonb
  );
$$);
