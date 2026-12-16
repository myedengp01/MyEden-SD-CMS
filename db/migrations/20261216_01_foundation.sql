-- MyEden SD@CMS — phase 0 foundation (16 Dec 2026, CLC "go").
-- Who is signed in: staff use their CMS login (tokens issued by the CMS project, trusted here as a custom OIDC provider);
-- parents and students sign in to this project (phone + SMS code). Every user gets one app_users row keyed by (issuer, sub).
-- Nothing is visible without a membership (staff) or a link to a child (parents, phase 1). RLS on every table.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- settings
create table public.sd_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
comment on table public.sd_settings is 'App settings. cms_issuer = the CMS project''s token issuer (staff); dpo = Data Protection Officer contact.';

insert into public.sd_settings (key, value) values
  ('cms_issuer', to_jsonb('https://vzngfswtofegimfcoigx.supabase.co/auth/v1'::text)),
  ('app_name', to_jsonb('MyEden Student Database & Central Management System (MyEden SD@CMS)'::text)),
  ('dpo', jsonb_build_object('name', 'CLC', 'role', 'Director, MyEden Group Sdn. Bhd.', 'email', '', 'phone', ''));

-- ---------------------------------------------------------------- companies and centres
create table public.sd_companies (
  code text primary key check (code ~ '^[A-Z0-9_]{2,20}$'),
  name text not null,
  registration_no text not null default '',
  address text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.sd_centres (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_]{2,20}$'),
  name text not null,
  kind text not null check (kind in ('taska', 'tadika', 'childcare', 'tuition')),
  regulator text not null default '' check (regulator in ('', 'JKM', 'KPM')),
  registration_no text not null default '',
  fee_company_code text not null references public.sd_companies (code),
  address text not null default '',
  licensed_capacity integer check (licensed_capacity is null or licensed_capacity >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index sd_centres_fee_company_idx on public.sd_centres (fee_company_code);
comment on column public.sd_centres.fee_company_code is 'The company that receives this centre''s fees (editable by HQ).';

insert into public.sd_companies (code, name) values
  ('MEG', 'Myeden Group Sdn. Bhd.'),
  ('MEH', 'MyEden Edu Hub');
insert into public.sd_centres (code, name, kind, regulator, fee_company_code) values
  ('EDEN_CC', 'Eden Childcare', 'childcare', '', 'MEG'),
  ('TASKA_GE', 'Taska Genius Eden', 'taska', 'JKM', 'MEG'),
  ('TADIKA_GE', 'Tadika Genius Eden', 'tadika', 'KPM', 'MEH'),
  ('TADIKA_HD', 'Tadika Happy Dino', 'tadika', 'KPM', 'MEH');

-- ---------------------------------------------------------------- users and roles
create table public.sd_users (
  id uuid primary key default gen_random_uuid(),
  issuer text not null,
  sub uuid not null,
  kind text not null check (kind in ('staff', 'parent', 'student')),
  display_name text not null default '',
  email text not null default '',
  phone text not null default '',
  cms_person_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  unique (issuer, sub)
);
comment on table public.sd_users is 'One row per signed-in person. Staff rows come from CMS tokens; parent / student rows from this project''s own sign-in.';

create table public.sd_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.sd_users (id) on delete cascade,
  centre_id uuid references public.sd_centres (id) on delete cascade,   -- null = all centres (HQ)
  role text not null check (role in ('hq_admin', 'centre_manager', 'teacher', 'office')),
  granted_by uuid references public.sd_users (id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (role <> 'hq_admin' or centre_id is null)
);
create unique index sd_memberships_live_uidx on public.sd_memberships (user_id, coalesce(centre_id, '00000000-0000-0000-0000-000000000000'::uuid), role) where revoked_at is null;
create index sd_memberships_user_idx on public.sd_memberships (user_id) where revoked_at is null;
create index sd_memberships_centre_idx on public.sd_memberships (centre_id);
create index sd_memberships_granted_by_idx on public.sd_memberships (granted_by);

-- ---------------------------------------------------------------- helpers (security definer, private schema)
create or replace function private.cms_issuer() returns text
language sql stable security definer set search_path = '' as $$
  select value #>> '{}' from public.sd_settings where key = 'cms_issuer'
$$;

create or replace function private.me() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from public.sd_users u
  where u.issuer = (select auth.jwt() ->> 'iss') and u.sub = (select auth.uid()) and u.active
$$;

create or replace function private.is_staff_token() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'iss') = private.cms_issuer(), false)
$$;

create or replace function private.is_hq() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff_token() and exists (
    select 1 from public.sd_memberships m
    where m.user_id = private.me() and m.role = 'hq_admin' and m.revoked_at is null)
$$;

-- true when the signed-in staff member holds one of the roles at that centre (HQ counts everywhere)
create or replace function private.has_role(p_centre uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff_token() and exists (
    select 1 from public.sd_memberships m
    where m.user_id = private.me() and m.revoked_at is null
      and (m.role = 'hq_admin' or (m.centre_id = p_centre and m.role = any (p_roles))))
$$;

create or replace function private.my_centres() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.sd_centres c
  where private.is_hq()
     or (private.is_staff_token() and exists (select 1 from public.sd_memberships m
          where m.user_id = private.me() and m.centre_id = c.id and m.revoked_at is null))
$$;

revoke all on all functions in schema private from public, anon;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------- audit trail
create table public.sd_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_user_id uuid,
  actor_issuer text,
  action text not null,
  table_name text not null,
  row_id text,
  detail jsonb not null default '{}'::jsonb
);
create index sd_audit_log_at_idx on public.sd_audit_log (at desc);
create index sd_audit_log_row_idx on public.sd_audit_log (table_name, row_id);
comment on table public.sd_audit_log is 'Who changed what (PDPA accountability). Written only by triggers; read by HQ.';

create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_old jsonb;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_old := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  insert into public.sd_audit_log (actor_user_id, actor_issuer, action, table_name, row_id, detail)
  values (private.me(), auth.jwt() ->> 'iss', lower(tg_op), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'code'),
          jsonb_build_object('new', case when tg_op = 'DELETE' then null else v_row end, 'old', v_old));
  return null;
end $$;

-- ---------------------------------------------------------------- PDPA: privacy notices and consent
create table public.sd_privacy_notices (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  lang text not null check (lang in ('en', 'zh', 'ms')),
  title text not null,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  effective_from date,
  published_by uuid references public.sd_users (id),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (version, lang)
);
create index sd_privacy_notices_published_by_idx on public.sd_privacy_notices (published_by);

create table public.sd_consent_types (
  code text primary key check (code ~ '^[a-z0-9_]{2,40}$'),
  name_en text not null, name_zh text not null default '', name_ms text not null default '',
  description_en text not null default '', description_zh text not null default '', description_ms text not null default '',
  required boolean not null default false,
  active boolean not null default true,
  sort integer not null default 0
);
insert into public.sd_consent_types (code, name_en, required, sort) values
  ('pdpa_notice', 'Privacy notice: collection and use of personal data', true, 10),
  ('photo_internal', 'Photos and videos shared with the child''s own parents in the app', false, 20),
  ('photo_class', 'Group photos shared with other parents of the class', false, 30),
  ('photo_marketing', 'Photos used in MyEden publicity (website, social media)', false, 40),
  ('medical_emergency', 'Emergency medical treatment when parents cannot be reached', true, 50),
  ('outings', 'Supervised outings and excursions', false, 60);

create table public.sd_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.sd_users (id) on delete cascade,   -- the parent / guardian giving consent
  child_id uuid,                                                              -- linked to the child record in phase 1
  consent_type text not null references public.sd_consent_types (code),
  notice_id uuid references public.sd_privacy_notices (id),
  granted boolean not null,
  method text not null default 'app' check (method in ('app', 'paper', 'staff_recorded')),
  recorded_by uuid references public.sd_users (id),
  recorded_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create index sd_consents_user_idx on public.sd_consents (user_id);
create index sd_consents_type_idx on public.sd_consents (consent_type);
create index sd_consents_notice_idx on public.sd_consents (notice_id);
create index sd_consents_recorded_by_idx on public.sd_consents (recorded_by);
create index sd_consents_child_idx on public.sd_consents (child_id);

-- ---------------------------------------------------------------- PDPA: breaches and data requests
create table public.sd_breaches (
  id uuid primary key default gen_random_uuid(),
  discovered_at timestamptz not null default now(),
  occurred_at timestamptz,
  summary text not null,
  data_affected text not null default '',
  people_affected integer,
  significant_harm boolean,
  significant_scale boolean,
  commissioner_due_at timestamptz,
  commissioner_notified_at timestamptz,
  subjects_notified_at timestamptz,
  actions_taken text not null default '',
  status text not null default 'open' check (status in ('open', 'notified', 'closed')),
  created_by uuid references public.sd_users (id),
  created_at timestamptz not null default now()
);
create index sd_breaches_created_by_idx on public.sd_breaches (created_by);
create or replace function private.breach_due() returns trigger
language plpgsql set search_path = '' as $$
begin new.commissioner_due_at := new.discovered_at + interval '72 hours'; return new; end $$;
create trigger sd_breaches_due before insert or update of discovered_at on public.sd_breaches
  for each row execute function private.breach_due();
comment on column public.sd_breaches.commissioner_due_at is 'Notify the PDP Commissioner within 72 hours of becoming aware (PDPA breach notification guideline, in force 1 June 2025).';

create table public.sd_data_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.sd_users (id) on delete cascade,
  kind text not null check (kind in ('access', 'correction', 'portability', 'withdraw_consent', 'other')),
  details text not null default '',
  status text not null default 'received' check (status in ('received', 'in_progress', 'done', 'refused')),
  received_at timestamptz not null default now(),
  due_at timestamptz not null default now() + interval '21 days',
  handled_by uuid references public.sd_users (id),
  closed_at timestamptz,
  response_note text not null default ''
);
create index sd_data_requests_requester_idx on public.sd_data_requests (requester_id);
create index sd_data_requests_handled_by_idx on public.sd_data_requests (handled_by);

-- ---------------------------------------------------------------- audit triggers
do $$ declare t text;
begin
  foreach t in array array['sd_settings', 'sd_companies', 'sd_centres', 'sd_memberships', 'sd_privacy_notices',
                           'sd_consent_types', 'sd_consents', 'sd_breaches', 'sd_data_requests'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row level security
alter table public.sd_settings enable row level security;
alter table public.sd_companies enable row level security;
alter table public.sd_centres enable row level security;
alter table public.sd_users enable row level security;
alter table public.sd_memberships enable row level security;
alter table public.sd_audit_log enable row level security;
alter table public.sd_privacy_notices enable row level security;
alter table public.sd_consent_types enable row level security;
alter table public.sd_consents enable row level security;
alter table public.sd_breaches enable row level security;
alter table public.sd_data_requests enable row level security;

-- settings: anyone signed in reads (app name, DPO contact); HQ writes
create policy sd_settings_read on public.sd_settings for select to authenticated using (true);
create policy sd_settings_write on public.sd_settings for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- companies / centres: staff read what they belong to (HQ all); parents read centre names (needed for registration); HQ writes
create policy sd_companies_read on public.sd_companies for select to authenticated using (true);
create policy sd_companies_write on public.sd_companies for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));
create policy sd_centres_read on public.sd_centres for select to authenticated using (true);
create policy sd_centres_write on public.sd_centres for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- users: own row; HQ all; centre managers see staff of their centres
create policy sd_users_read on public.sd_users for select to authenticated using (
  id = (select private.me()) or (select private.is_hq())
  or exists (select 1 from public.sd_memberships m where m.user_id = sd_users.id and m.revoked_at is null
             and private.has_role(m.centre_id, array['centre_manager'])));
create policy sd_users_hq_write on public.sd_users for update to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- memberships: own; HQ all; centre manager reads and grants teacher / office in own centre
create policy sd_memberships_read on public.sd_memberships for select to authenticated using (
  user_id = (select private.me()) or (select private.is_hq()) or private.has_role(centre_id, array['centre_manager']));
create policy sd_memberships_insert on public.sd_memberships for insert to authenticated with check (
  (select private.is_hq())
  or (role in ('teacher', 'office') and centre_id is not null and private.has_role(centre_id, array['centre_manager'])));
create policy sd_memberships_update on public.sd_memberships for update to authenticated using (
  (select private.is_hq()) or (role in ('teacher', 'office') and private.has_role(centre_id, array['centre_manager'])))
  with check ((select private.is_hq()) or (role in ('teacher', 'office') and private.has_role(centre_id, array['centre_manager'])));

-- audit: HQ reads; nobody writes directly (triggers do)
create policy sd_audit_read on public.sd_audit_log for select to authenticated using ((select private.is_hq()));

-- privacy notices: published ones readable by everyone signed in; drafts and writes HQ only
create policy sd_notices_read on public.sd_privacy_notices for select to authenticated using (status = 'published' or (select private.is_hq()));
create policy sd_notices_write on public.sd_privacy_notices for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- consent types: readable by all signed in; HQ writes
create policy sd_consent_types_read on public.sd_consent_types for select to authenticated using (true);
create policy sd_consent_types_write on public.sd_consent_types for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- consents: a parent reads and gives their own (withdrawal = update withdrawn_at); HQ reads all and records paper consents
create policy sd_consents_read on public.sd_consents for select to authenticated using (user_id = (select private.me()) or (select private.is_hq()));
create policy sd_consents_insert on public.sd_consents for insert to authenticated with check (
  (user_id = (select private.me()) and method = 'app') or (select private.is_hq()));
create policy sd_consents_withdraw on public.sd_consents for update to authenticated
  using (user_id = (select private.me()) or (select private.is_hq()))
  with check (user_id = (select private.me()) or (select private.is_hq()));

-- breaches: HQ (the DPO) only
create policy sd_breaches_all on public.sd_breaches for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- data requests: the person makes and reads their own; HQ handles all
create policy sd_requests_read on public.sd_data_requests for select to authenticated using (requester_id = (select private.me()) or (select private.is_hq()));
create policy sd_requests_insert on public.sd_data_requests for insert to authenticated with check (
  requester_id = (select private.me()) and status = 'received' and handled_by is null);
create policy sd_requests_update on public.sd_data_requests for update to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- no anonymous access anywhere
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------- sign-in hook: who am I
-- Called by the app right after sign-in. Creates the person's row the first time (no access until a membership / child link
-- is added) and returns what the app needs to draw the right face.
create or replace function public.sd_whoami() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_iss text := auth.jwt() ->> 'iss'; v_sub uuid := auth.uid(); v_staff boolean; v_id uuid; v_kind text;
begin
  if v_sub is null then raise exception 'not signed in'; end if;
  v_staff := v_iss = private.cms_issuer();
  insert into public.sd_users (issuer, sub, kind, email, phone)
  values (v_iss, v_sub, case when v_staff then 'staff' else 'parent' end,
          coalesce(auth.jwt() ->> 'email', ''), coalesce(auth.jwt() ->> 'phone', ''))
  on conflict (issuer, sub) do update set last_seen_at = now()
  returning id, kind into v_id, v_kind;
  return jsonb_build_object(
    'user_id', v_id, 'kind', v_kind, 'staff', v_staff,
    'active', (select active from public.sd_users where id = v_id),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'centre_id', m.centre_id,
                         'centre', c.name) order by c.name nulls first)
                       from public.sd_memberships m left join public.sd_centres c on c.id = m.centre_id
                       where m.user_id = v_id and m.revoked_at is null), '[]'::jsonb),
    'consents_needed', (select coalesce(jsonb_agg(t.code order by t.sort), '[]'::jsonb) from public.sd_consent_types t
                        where t.required and t.active and not v_staff and not exists (
                          select 1 from public.sd_consents k where k.user_id = v_id and k.consent_type = t.code
                            and k.granted and k.withdrawn_at is null)));
end $$;
revoke all on function public.sd_whoami() from public, anon;
grant execute on function public.sd_whoami() to authenticated;
