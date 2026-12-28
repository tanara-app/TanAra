-- «وضعیت خانواده» (js/ui/family.js): on which days each member was active, read straight from what they logged. Only days leave
-- a member's rows: that food was logged, that there was activity, and that anything at all was. No food, calories, minutes or
-- weight. Whoever turned «من را نشان بده» off (profile.data.statusHidden) is in nobody's list but their own.
-- Only for the family: an account that is not in usage_members gets nothing.
create function public.family_status(since date, day date) returns table (
  user_id uuid, name text, me boolean, state text, food date[], move date[], seen date[], last date
)
language sql stable security definer set search_path = '' as $$
  with w as (select greatest(since, current_date - 40) as a, least(day, current_date + 1) as b)
  select m.user_id, m.name, m.user_id = (select auth.uid()),
    case
      when exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p.data->'pauses') = 'array' then p.data->'pauses' else '[]'::jsonb end) x
                   where x->>'from' <= w.b::text and x->>'to' >= w.b::text) then 'pause'
      when p.data->'weighOnly'->>'dow' is not null then 'weekly'
    end,
    array(select distinct e.day from public.entries e where e.user_id = m.user_id and e.day between w.a and w.b order by 1),
    array(select distinct a.day from public.activity a where a.user_id = m.user_id and a.minutes > 0 and a.day between w.a and w.b order by 1),
    array(select k.day from public.weights k where k.user_id = m.user_id and k.day between w.a and w.b
          union select c.day from public.waists c where c.user_id = m.user_id and c.day between w.a and w.b order by 1),
    greatest(
      (select max(e.day) from public.entries e where e.user_id = m.user_id and e.day <= w.b),
      (select max(a.day) from public.activity a where a.user_id = m.user_id and a.minutes > 0 and a.day <= w.b),
      (select max(k.day) from public.weights k where k.user_id = m.user_id and k.day <= w.b),
      (select max(c.day) from public.waists c where c.user_id = m.user_id and c.day <= w.b))
  from public.usage_members m join public.profile p on p.user_id = m.user_id cross join w
  where exists (select 1 from public.usage_members u where u.user_id = (select auth.uid()))
    and coalesce((p.data->>'onboarded')::boolean, false)
    and (m.user_id = (select auth.uid()) or not coalesce((p.data->>'statusHidden')::boolean, false))
  order by m.name;
$$;
revoke all on function public.family_status(date, date) from public, anon;
grant execute on function public.family_status(date, date) to authenticated;
