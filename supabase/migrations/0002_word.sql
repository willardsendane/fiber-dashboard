-- "My Word": the promise a rep signs to start a trip, and the manager's signature under it.
alter table private.trips add column word jsonb, add column countersign text;

-- A signature is a drawn line: only M, L and whole numbers.
create function private.is_signature(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(char_length(p) between 5 and 20000 and p ~ '^[ML0-9 -]+$', false)
$$;

create or replace function public.rep_load(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.reps; t private.trips;
begin
  select * into r from private.reps where token = p_token and active;
  if not found then return null; end if;
  select * into t from private.trips where rep_id = r.id and ended_at is null order by started_at desc limit 1;
  return jsonb_build_object('name', r.name, 'dealPay', r.deal_pay, 'trip', case when t.id is null then null else
    jsonb_build_object('id', t.id, 'goals', t.goals, 'day', t.day, 'word', t.word, 'countersign', t.countersign, 'startedAt', private.ms(t.started_at), 'taps',
      (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'type', p.type, 'at', private.ms(p.at), 'day', p.day) order by p.at, p.id), '[]')
       from private.taps p where p.trip_id = t.id and not p.gone)) end);
end $$;

create or replace function public.rep_save(p_token text, p_trip jsonb, p_taps jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.reps; v_trip uuid := (p_trip->>'id')::uuid; g jsonb := p_trip->'goals'; v_goals jsonb; w jsonb := p_trip->'word'; v_word jsonb;
begin
  select * into r from private.reps where token = p_token and active;
  if not found then return null; end if;
  if jsonb_typeof(p_taps) <> 'array' or jsonb_array_length(p_taps) > 1000 then raise exception 'Too many taps at once'; end if;
  v_goals := jsonb_build_object(
    'commission', least(100000, greatest(500, (g->>'commission')::int)), 'days', least(14, greatest(1, (g->>'days')::int)),
    'testsOn', coalesce((g->>'testsOn')::boolean, false), 'tests', least(500, greatest(0, (g->>'tests')::int)) ,
    'rate', least(50, greatest(1, (g->>'rate')::int)), 'first', least(1260, greatest(360, (g->>'first')::int)),
    'hours', least(720, greatest(240, (g->>'hours')::int)), 'useReal', coalesce((g->>'useReal')::boolean, false));
  if g->>'tests' is null then v_goals := v_goals || '{"tests": null}'; end if;

  if jsonb_typeof(w) = 'object' then
    if not private.is_signature(w->>'sign') then raise exception 'Bad signature'; end if;
    v_word := jsonb_build_object('reason', left(w->>'reason', 80), 'share', coalesce((w->>'share')::boolean, false), 'sign', w->>'sign', 'at', (w->>'at')::bigint,
      'commission', (w->>'commission')::int, 'deals', (w->>'deals')::int, 'days', (w->>'days')::int, 'knocks', (w->>'knocks')::int);
  end if;

  insert into private.trips as t (id, rep_id, word, goals, day, started_at)
  values (v_trip, r.id, v_word, v_goals, (p_trip->>'day')::int, least(now(), to_timestamp((p_trip->>'startedAt')::bigint / 1000.0)))
  on conflict (id) do update set goals = excluded.goals, day = excluded.day, word = coalesce(excluded.word, t.word), updated_at = now()
    where t.rep_id = r.id and t.ended_at is null;
  if not exists (select 1 from private.trips where id = v_trip and rep_id = r.id) then raise exception 'Not this rep''s trip'; end if;

  insert into private.taps as p (id, trip_id, type, at, day)
  select (x->>'id')::uuid, v_trip, x->>'type', to_timestamp((x->>'at')::bigint / 1000.0), (x->>'day')::int
  from jsonb_array_elements(p_taps) x where not coalesce((x->>'gone')::boolean, false)
  on conflict (id) do update set gone = false where p.trip_id = v_trip;
  update private.taps p set gone = true from jsonb_array_elements(p_taps) x
  where p.id = (x->>'id')::uuid and p.trip_id = v_trip and (x->>'gone')::boolean;

  if (p_trip->>'ended')::boolean then
    update private.trips set ended_at = now(), final_pay = r.deal_pay where id = v_trip and ended_at is null;
  end if;
  return jsonb_build_object('name', r.name, 'dealPay', r.deal_pay);
end $$;

-- The rep's reason is left out unless they chose to share it.
create or replace function public.portal_reps(p_session text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_manager(p_session) then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'dealPay', r.deal_pay, 'token', r.token, 'active', r.active,
    'trip', case when t.id is null then null else jsonb_build_object('id', t.id, 'countersign', t.countersign,
      'word', case when (t.word->>'share')::boolean then t.word else t.word - 'reason' end, 'goal', (t.goals->>'commission')::int, 'day', t.day, 'days', (t.goals->>'days')::int,
      'knocks', n.knocks, 'deals', n.deals, 'todayKnocks', n.today_knocks, 'todayDeals', n.today_deals, 'lastTap', private.ms(n.last_tap)) end) order by lower(r.name), r.id), '[]')
  from private.reps r
  left join lateral (select * from private.trips where rep_id = r.id and ended_at is null order by started_at desc limit 1) t on true
  left join lateral (select count(*) filter (where type = 'knock') knocks, count(*) filter (where type = 'deal') deals,
      count(*) filter (where type = 'knock' and p.day = t.day) today_knocks, count(*) filter (where type = 'deal' and p.day = t.day) today_deals, max(at) last_tap
    from private.taps p where p.trip_id = t.id and not p.gone) n on true);
end $$;

create function public.portal_countersign(p_session text, p_trip uuid, p_sign text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_manager(p_session) then return false; end if;
  if not private.is_signature(p_sign) then raise exception 'Bad signature'; end if;
  update private.trips set countersign = p_sign where id = p_trip and word is not null and ended_at is null;
  return true;
end $$;

revoke all on function private.is_signature(text), public.portal_countersign(text, uuid, text) from public, anon, authenticated;
grant execute on function public.portal_countersign(text, uuid, text) to anon;
