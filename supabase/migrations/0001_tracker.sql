-- Tables live in a schema the web can't reach. The app only calls the functions at the bottom.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.reps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  token text not null unique, -- the secret part of the rep's link
  deal_pay int not null default 225 check (deal_pay between 1 and 10000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table private.trips (
  id uuid primary key, -- made on the phone, so a trip can start with no signal
  rep_id uuid not null references private.reps(id),
  goals jsonb not null,
  day int not null check (day between 1 and 100),
  started_at timestamptz not null,
  ended_at timestamptz,
  final_pay int, -- commission per deal when the trip ended
  updated_at timestamptz not null default now()
);
create index on private.trips (rep_id, started_at desc);

create table private.taps (
  id uuid primary key, -- made on the phone, so sending one twice is harmless
  trip_id uuid not null references private.trips(id),
  type text not null check (type in ('knock', 'test', 'deal')),
  at timestamptz not null,
  day int not null check (day between 1 and 100),
  gone boolean not null default false -- taken back by the rep
);
create index on private.taps (trip_id, at);

create table private.manager (
  only_row boolean primary key default true check (only_row),
  password_hash text,
  setup_hash bytea,
  setup_until timestamptz
);
insert into private.manager default values;
create table private.sessions (token_hash bytea primary key, expires_at timestamptz not null);
create table private.failed_logins (at timestamptz not null default now());
create index on private.failed_logins (at);

alter table private.reps enable row level security;
alter table private.trips enable row level security;
alter table private.taps enable row level security;
alter table private.manager enable row level security;
alter table private.sessions enable row level security;
alter table private.failed_logins enable row level security;

create function private.secret(bytes int) returns text language sql volatile set search_path = '' as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(bytes), 'base64'), '+/', '-_'), '=')
$$;
create function private.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $$
  select round(extract(epoch from t) * 1000)::bigint
$$;
create function private.new_session() returns text language plpgsql set search_path = '' as $$
declare t text := private.secret(32);
begin
  delete from private.sessions where expires_at < now();
  insert into private.sessions values (sha256(convert_to(t, 'UTF8')), now() + interval '30 days');
  return t;
end $$;
create function private.is_manager(p_session text) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from private.sessions where token_hash = sha256(convert_to(coalesce(p_session, ''), 'UTF8')) and expires_at > now())
$$;

-- What a rep's phone loads: their name, their own commission per deal, and the trip they are on.
create function public.rep_load(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.reps; t private.trips;
begin
  select * into r from private.reps where token = p_token and active;
  if not found then return null; end if;
  select * into t from private.trips where rep_id = r.id and ended_at is null order by started_at desc limit 1;
  return jsonb_build_object('name', r.name, 'dealPay', r.deal_pay, 'trip', case when t.id is null then null else
    jsonb_build_object('id', t.id, 'goals', t.goals, 'day', t.day, 'startedAt', private.ms(t.started_at), 'taps',
      (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'type', p.type, 'at', private.ms(p.at), 'day', p.day) order by p.at, p.id), '[]')
       from private.taps p where p.trip_id = t.id and not p.gone)) end);
end $$;

-- Saves a trip and the taps that changed. Safe to repeat.
create function public.rep_save(p_token text, p_trip jsonb, p_taps jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.reps; v_trip uuid := (p_trip->>'id')::uuid; g jsonb := p_trip->'goals'; v_goals jsonb;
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

  insert into private.trips as t (id, rep_id, goals, day, started_at)
  values (v_trip, r.id, v_goals, (p_trip->>'day')::int, least(now(), to_timestamp((p_trip->>'startedAt')::bigint / 1000.0)))
  on conflict (id) do update set goals = excluded.goals, day = excluded.day, updated_at = now()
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

-- One-time link that lets the manager choose a password.
create function public.portal_setup(p_code text, p_password text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_password is null or char_length(p_password) not between 10 and 72 then return null; end if;
  update private.manager set password_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), setup_hash = null, setup_until = null
  where setup_hash = sha256(convert_to(p_code, 'UTF8')) and setup_until > now();
  if not found then return null; end if;
  delete from private.sessions;
  return private.new_session();
end $$;

-- Returns a session, 'wrong', or 'wait' after 20 wrong tries in 15 minutes.
create function public.portal_login(p_password text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  delete from private.failed_logins where at < now() - interval '15 minutes';
  if (select count(*) from private.failed_logins) >= 20 then return '{"error": "wait"}'; end if;
  select password_hash into h from private.manager;
  if h is null or extensions.crypt(coalesce(p_password, ''), h) <> h then
    insert into private.failed_logins default values;
    return '{"error": "wrong"}';
  end if;
  return jsonb_build_object('session', private.new_session());
end $$;

create function public.portal_logout(p_session text) returns void language sql security definer set search_path = '' as $$
  delete from private.sessions where token_hash = sha256(convert_to(p_session, 'UTF8'))
$$;

-- Every rep with their rate, link and current trip. Null when signed out.
create function public.portal_reps(p_session text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_manager(p_session) then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'dealPay', r.deal_pay, 'token', r.token, 'active', r.active,
    'trip', case when t.id is null then null else jsonb_build_object('goal', (t.goals->>'commission')::int, 'day', t.day, 'days', (t.goals->>'days')::int,
      'knocks', n.knocks, 'deals', n.deals, 'todayKnocks', n.today_knocks, 'todayDeals', n.today_deals, 'lastTap', private.ms(n.last_tap)) end) order by lower(r.name), r.id), '[]')
  from private.reps r
  left join lateral (select * from private.trips where rep_id = r.id and ended_at is null order by started_at desc limit 1) t on true
  left join lateral (select count(*) filter (where type = 'knock') knocks, count(*) filter (where type = 'deal') deals,
      count(*) filter (where type = 'knock' and p.day = t.day) today_knocks, count(*) filter (where type = 'deal' and p.day = t.day) today_deals, max(at) last_tap
    from private.taps p where p.trip_id = t.id and not p.gone) n on true);
end $$;

-- Adds a rep (no id) or changes one. Returns false when signed out.
create function public.portal_save_rep(p_session text, p_id uuid, p_name text, p_deal_pay int, p_active boolean) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_manager(p_session) then return false; end if;
  if p_id is null then
    insert into private.reps (name, deal_pay, token) values (trim(p_name), p_deal_pay, private.secret(16));
  else
    update private.reps set name = trim(p_name), deal_pay = p_deal_pay, active = p_active where id = p_id;
  end if;
  return true;
end $$;

-- Replaces a rep's link. The old one stops working.
create function public.portal_new_link(p_session text, p_id uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_manager(p_session) then return false; end if;
  update private.reps set token = private.secret(16) where id = p_id;
  return true;
end $$;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.rep_load(text), public.rep_save(text, jsonb, jsonb), public.portal_setup(text, text), public.portal_login(text), public.portal_logout(text),
  public.portal_reps(text), public.portal_save_rep(text, uuid, text, int, boolean), public.portal_new_link(text, uuid) from public, anon, authenticated;
grant execute on function public.rep_load(text), public.rep_save(text, jsonb, jsonb), public.portal_setup(text, text), public.portal_login(text), public.portal_logout(text),
  public.portal_reps(text), public.portal_save_rep(text, uuid, text, int, boolean), public.portal_new_link(text, uuid) to anon;
