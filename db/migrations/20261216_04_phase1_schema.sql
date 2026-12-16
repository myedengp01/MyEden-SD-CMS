-- MyEden SD@CMS — phase 1: students, families, admissions (16 Dec 2026, CLC "go").
-- Children's identity numbers, guardians' IC numbers and documents live in separate "private" tables, visible to HQ,
-- the centre's manager / office, the child's own guardians, and teachers only with an approved, time-limited access request.

-- ---------------------------------------------------------------- centre details used on forms and letterheads
alter table public.sd_centres
  add column if not exists legal_name text not null default '',
  add column if not exists ssm_no text not null default '',
  add column if not exists phone text not null default '',
  add column if not exists email text not null default '',
  add column if not exists hours text not null default '',
  add column if not exists centre_word text not null default 'Centre',
  add column if not exists letterhead text not null default '',
  add column if not exists logo text not null default '';
comment on column public.sd_centres.centre_word is 'How forms refer to the centre: Daycare Center or Kindergarten.';
comment on column public.sd_centres.letterhead is 'Path of the letterhead image in the app (assets/letterheads/...).';

-- ---------------------------------------------------------------- levels and programmes (editable by HQ)
create table public.sd_levels (
  code text primary key check (code ~ '^[A-Z0-9_]{1,20}$'),
  name text not null,
  age_from_months integer, age_to_months integer,
  sort integer not null default 0,
  active boolean not null default true
);
create table public.sd_programmes (
  code text primary key check (code ~ '^[A-Z0-9_]{1,30}$'),
  name text not null,
  centre_kinds text[] not null default '{}',
  sort integer not null default 0,
  active boolean not null default true
);

-- ---------------------------------------------------------------- students
create sequence public.sd_student_serial;
create table public.sd_students (
  id uuid primary key default gen_random_uuid(),
  student_no text not null unique,
  full_name text not null,
  name_zh text not null default '',
  gender text not null default '' check (gender in ('', 'male', 'female')),
  dob date,
  photo_path text not null default '',
  home_language text not null default '',
  address text not null default '',
  postcode text not null default '',
  state text not null default '',
  school text not null default '',
  medical_notes text not null default '',
  allergies text not null default '',
  special_needs text not null default '',
  status text not null default 'enrolled' check (status in ('enquiry', 'enrolled', 'on_hold', 'withdrawn', 'transferred', 'graduated')),
  centre_id uuid not null references public.sd_centres (id),
  level_code text references public.sd_levels (code),
  programme_codes text[] not null default '{}',
  enrolled_on date,
  left_on date,
  left_reason text not null default '',
  source text not null default '',
  import_ref text,
  created_by uuid references public.sd_users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sd_students_centre_idx on public.sd_students (centre_id, status);
create index sd_students_level_idx on public.sd_students (level_code);
create index sd_students_created_by_idx on public.sd_students (created_by);
create index sd_students_name_idx on public.sd_students (lower(full_name));

create table public.sd_student_private (
  student_id uuid primary key references public.sd_students (id) on delete cascade,
  mykid_no text not null default '',
  birth_cert_no text not null default '',
  nationality text not null default '',
  updated_at timestamptz not null default now()
);

create table public.sd_student_history (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.sd_students (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('status', 'centre', 'level', 'programme', 'note')),
  from_value text not null default '',
  to_value text not null default '',
  reason text not null default '',
  by_user uuid references public.sd_users (id)
);
create index sd_student_history_student_idx on public.sd_student_history (student_id, at desc);
create index sd_student_history_by_idx on public.sd_student_history (by_user);

-- ---------------------------------------------------------------- families
create table public.sd_guardians (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null default '',
  phone_norm text not null default '',
  email text not null default '',
  address text not null default '',
  occupation text not null default '',
  photo_path text not null default '',
  user_id uuid references public.sd_users (id) on delete set null,   -- the parent's app account, linked by phone
  created_at timestamptz not null default now()
);
create index sd_guardians_phone_idx on public.sd_guardians (phone_norm);
create index sd_guardians_user_idx on public.sd_guardians (user_id);

create table public.sd_guardian_private (
  guardian_id uuid primary key references public.sd_guardians (id) on delete cascade,
  ic_passport text not null default ''
);

create table public.sd_student_guardians (
  student_id uuid not null references public.sd_students (id) on delete cascade,
  guardian_id uuid not null references public.sd_guardians (id) on delete cascade,
  relationship text not null default 'guardian' check (relationship in ('father', 'mother', 'guardian', 'grandparent', 'other')),
  is_primary boolean not null default false,
  can_pickup boolean not null default true,
  sort integer not null default 0,
  primary key (student_id, guardian_id)
);
create index sd_student_guardians_guardian_idx on public.sd_student_guardians (guardian_id);

create table public.sd_pickup_persons (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.sd_students (id) on delete cascade,
  full_name text not null,
  relationship text not null default '',
  phone text not null default '',
  ic_last4 text not null default '',
  photo_path text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index sd_pickup_student_idx on public.sd_pickup_persons (student_id);

create table public.sd_emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.sd_students (id) on delete cascade,
  full_name text not null,
  relationship text not null default '',
  phone text not null,
  sort integer not null default 0
);
create index sd_emergency_student_idx on public.sd_emergency_contacts (student_id);

create table public.sd_custody_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.sd_students (id) on delete cascade,
  restricted_person text not null default '',
  details text not null,
  active boolean not null default true,
  created_by uuid references public.sd_users (id),
  created_at timestamptz not null default now()
);
create index sd_custody_student_idx on public.sd_custody_notes (student_id);
create index sd_custody_created_by_idx on public.sd_custody_notes (created_by);

-- ---------------------------------------------------------------- documents (files in the private storage bucket sd-docs)
create table public.sd_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.sd_students (id) on delete cascade,
  registration_id uuid,
  kind text not null check (kind in ('mykid', 'birth_cert', 'ic_father', 'ic_mother', 'ic_guardian', 'photo_child',
                                     'photo_father', 'photo_mother', 'photo_guardian', 'custody_order', 'medical', 'signed_forms', 'other')),
  storage_path text not null,
  file_name text not null default '',
  expires_on date,
  review_on date,
  note text not null default '',
  uploaded_by uuid references public.sd_users (id),
  created_at timestamptz not null default now()
);
create index sd_documents_student_idx on public.sd_documents (student_id);
create index sd_documents_reg_idx on public.sd_documents (registration_id);
create index sd_documents_uploaded_by_idx on public.sd_documents (uploaded_by);

-- ---------------------------------------------------------------- form templates (versioned; text with {{placeholders}})
create table public.sd_form_templates (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code in ('tnc', 'indemnity', 'media_consent')),
  version text not null,
  title text not null,
  body text not null,
  status text not null default 'published' check (status in ('draft', 'published', 'retired')),
  created_by uuid references public.sd_users (id),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (code, version)
);
create index sd_form_templates_created_by_idx on public.sd_form_templates (created_by);

-- ---------------------------------------------------------------- online registration
create table public.sd_registrations (
  id uuid primary key default gen_random_uuid(),
  centre_id uuid not null references public.sd_centres (id),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'changes_requested', 'approved', 'rejected')),
  data jsonb not null default '{}'::jsonb,
  templates jsonb not null default '{}'::jsonb,   -- template ids / versions signed
  signed_name text not null default '',
  signed_at timestamptz,
  signature_path text not null default '',
  pdf_path text not null default '',
  submitted_by uuid references public.sd_users (id),
  entered_by_staff boolean not null default false,
  submitted_at timestamptz,
  review_note text not null default '',
  reviewed_by uuid references public.sd_users (id),
  reviewed_at timestamptz,
  student_id uuid references public.sd_students (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sd_reg_centre_idx on public.sd_registrations (centre_id, status);
create index sd_reg_submitted_by_idx on public.sd_registrations (submitted_by);
create index sd_reg_reviewed_by_idx on public.sd_registrations (reviewed_by);
create index sd_reg_student_idx on public.sd_registrations (student_id);
alter table public.sd_documents add constraint sd_documents_reg_fk foreign key (registration_id) references public.sd_registrations (id) on delete cascade;

-- ---------------------------------------------------------------- teachers' access to private data, by request
create table public.sd_access_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.sd_students (id) on delete cascade,
  requester_id uuid not null references public.sd_users (id) on delete cascade,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired')),
  decided_by uuid references public.sd_users (id),
  decided_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index sd_access_req_student_idx on public.sd_access_requests (student_id, requester_id);
create index sd_access_req_requester_idx on public.sd_access_requests (requester_id);
create index sd_access_req_decided_by_idx on public.sd_access_requests (decided_by);

-- ---------------------------------------------------------------- needs-confirmation log
create table public.sd_pending_items (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  detail text not null default '',
  centre_id uuid references public.sd_centres (id),
  status text not null default 'open' check (status in ('open', 'done')),
  resolution text not null default '',
  resolved_by uuid references public.sd_users (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index sd_pending_centre_idx on public.sd_pending_items (centre_id);
create index sd_pending_resolved_by_idx on public.sd_pending_items (resolved_by);

-- ---------------------------------------------------------------- import review (rows from an Excel export, confirmed one by one)
create table public.sd_import_rows (
  id uuid primary key default gen_random_uuid(),
  batch text not null,
  row_no integer not null,
  raw jsonb not null,
  suggested jsonb not null default '{}'::jsonb,
  flags text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'skipped', 'applied')),
  student_id uuid references public.sd_students (id) on delete set null,
  decided_by uuid references public.sd_users (id),
  decided_at timestamptz,
  created_by uuid references public.sd_users (id),
  created_at timestamptz not null default now(),
  unique (batch, row_no)
);
create index sd_import_batch_idx on public.sd_import_rows (batch, status);
create index sd_import_student_idx on public.sd_import_rows (student_id);
create index sd_import_decided_by_idx on public.sd_import_rows (decided_by);
create index sd_import_created_by_idx on public.sd_import_rows (created_by);

insert into public.sd_settings (key, value) values
  ('access_request_days', '7'::jsonb),
  ('access_approvers', to_jsonb('hq'::text))   -- 'hq' or 'hq_and_managers'
on conflict (key) do nothing;

-- ---------------------------------------------------------------- helpers
create or replace function private.norm_phone(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when d = '' then ''
    when d like '0%' then '6' || d
    when d like '60%' or d like '65%' then d
    else '60' || d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

create or replace function private.student_centre(p_student uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select centre_id from public.sd_students where id = p_student
$$;

-- parent: is the signed-in parent a guardian of this child?
create or replace function private.is_my_child(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not private.is_staff_token() and exists (
    select 1 from public.sd_student_guardians sg join public.sd_guardians g on g.id = sg.guardian_id
    where sg.student_id = p_student and g.user_id = private.me())
$$;

-- any staff role at the child's centre, or the child's guardian
create or replace function private.can_see_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role(private.student_centre(p_student), array['centre_manager', 'office', 'teacher'])
      or private.is_my_child(p_student)
$$;

create or replace function private.can_edit_centre(p_centre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.has_role(p_centre, array['centre_manager', 'office'])
$$;

-- private data: HQ, centre manager / office, the child's guardian, or a teacher with an approved, unexpired request
create or replace function private.can_see_private(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_edit_centre(private.student_centre(p_student))
      or private.is_my_child(p_student)
      or (private.has_role(private.student_centre(p_student), array['teacher']) and exists (
            select 1 from public.sd_access_requests r where r.student_id = p_student and r.requester_id = private.me()
              and r.status = 'approved' and r.expires_at > now()))
$$;

create or replace function private.can_approve_access(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_hq()
      or ((select value #>> '{}' from public.sd_settings where key = 'access_approvers') = 'hq_and_managers'
          and private.has_role(private.student_centre(p_student), array['centre_manager']))
$$;

-- registration: the parent who started it, or the centre's manager / office (HQ everywhere)
create or replace function private.can_see_registration(p_reg uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sd_registrations r where r.id = p_reg
    and ((r.submitted_by = private.me() and not r.entered_by_staff) or private.can_edit_centre(r.centre_id)
         or (r.student_id is not null and private.can_see_private(r.student_id))))
$$;

-- storage path rules: reg/<registration id>/... or stu/<student id>/...
create or replace function private.can_read_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_kind text := split_part(p_name, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_name, '/', 2)::uuid; exception when others then return false; end;
  if v_kind = 'reg' then return private.can_see_registration(v_id); end if;
  if v_kind = 'stu' then return private.can_see_private(v_id); end if;
  return false;
end $$;

create or replace function private.can_write_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_kind text := split_part(p_name, '/', 1); v_id uuid;
begin
  begin v_id := split_part(p_name, '/', 2)::uuid; exception when others then return false; end;
  if v_kind = 'reg' then
    return exists (select 1 from public.sd_registrations r where r.id = v_id
      and ((r.submitted_by = private.me() and r.status in ('draft', 'changes_requested')) or private.can_edit_centre(r.centre_id)));
  end if;
  if v_kind = 'stu' then return private.can_edit_centre(private.student_centre(v_id)) or private.is_my_child(v_id); end if;
  return false;
end $$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------- student number SID-MMYY-00000 (running number never restarts)
create or replace function private.next_student_no(p_enrolled date) returns text
language sql volatile security definer set search_path = '' as $$
  select 'SID-' || to_char(coalesce(p_enrolled, current_date), 'MMYY') || '-' || lpad(nextval('public.sd_student_serial')::text, 5, '0')
$$;

create or replace function private.student_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.student_no is null or new.student_no = '' then new.student_no := private.next_student_no(new.enrolled_on); end if;
  new.updated_at := now();
  return new;
end $$;
create trigger sd_students_defaults before insert or update on public.sd_students
  for each row execute function private.student_defaults();

-- history of status / centre / level changes
create or replace function private.student_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      insert into public.sd_student_history (student_id, kind, from_value, to_value, reason, by_user)
      values (new.id, 'status', old.status, new.status, new.left_reason, private.me()); end if;
    if new.centre_id is distinct from old.centre_id then
      insert into public.sd_student_history (student_id, kind, from_value, to_value, by_user)
      values (new.id, 'centre', old.centre_id::text, new.centre_id::text, private.me()); end if;
    if new.level_code is distinct from old.level_code then
      insert into public.sd_student_history (student_id, kind, from_value, to_value, by_user)
      values (new.id, 'level', coalesce(old.level_code, ''), coalesce(new.level_code, ''), private.me()); end if;
  end if;
  return null;
end $$;
create trigger sd_students_history after update on public.sd_students
  for each row execute function private.student_history();

create or replace function private.guardian_phone() returns trigger
language plpgsql set search_path = '' as $$
begin new.phone_norm := private.norm_phone(new.phone); return new; end $$;
create trigger sd_guardians_phone before insert or update of phone on public.sd_guardians
  for each row execute function private.guardian_phone();

-- access requests: approval sets the expiry from the setting
create or replace function private.access_request_expiry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'approved' and (old.status is distinct from 'approved') then
    new.decided_at := now(); new.decided_by := private.me();
    new.expires_at := now() + make_interval(days => coalesce((select (value #>> '{}')::int from public.sd_settings where key = 'access_request_days'), 7));
  elsif new.status = 'rejected' and old.status is distinct from 'rejected' then
    new.decided_at := now(); new.decided_by := private.me();
  end if;
  return new;
end $$;
create trigger sd_access_requests_expiry before update on public.sd_access_requests
  for each row execute function private.access_request_expiry();

-- audit: private tables log which columns changed, never the identity numbers themselves
create or replace function private.audit_keys() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
        v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end; v_keys text[];
begin
  select coalesce(array_agg(k), '{}') into v_keys from jsonb_object_keys(v_new || v_old) k where v_new -> k is distinct from v_old -> k;
  insert into public.sd_audit_log (actor_user_id, actor_issuer, action, table_name, row_id, detail)
  values (private.me(), auth.jwt() ->> 'iss', lower(tg_op), tg_table_name,
          coalesce(v_new ->> 'student_id', v_new ->> 'guardian_id', v_old ->> 'student_id', v_old ->> 'guardian_id'),
          jsonb_build_object('changed', to_jsonb(v_keys)));
  return null;
end $$;
create trigger sd_student_private_audit after insert or update or delete on public.sd_student_private for each row execute function private.audit_keys();
create trigger sd_guardian_private_audit after insert or update or delete on public.sd_guardian_private for each row execute function private.audit_keys();

do $$ declare t text;
begin
  foreach t in array array['sd_levels', 'sd_programmes', 'sd_students', 'sd_guardians',
    'sd_student_guardians', 'sd_pickup_persons', 'sd_emergency_contacts', 'sd_custody_notes', 'sd_documents', 'sd_form_templates',
    'sd_registrations', 'sd_access_requests', 'sd_pending_items'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row level security
do $$ declare t text;
begin
  foreach t in array array['sd_levels', 'sd_programmes', 'sd_students', 'sd_student_private', 'sd_student_history', 'sd_guardians',
    'sd_guardian_private', 'sd_student_guardians', 'sd_pickup_persons', 'sd_emergency_contacts', 'sd_custody_notes', 'sd_documents',
    'sd_form_templates', 'sd_registrations', 'sd_access_requests', 'sd_pending_items', 'sd_import_rows'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- reference lists: everyone signed in reads; HQ writes
create policy sd_levels_read on public.sd_levels for select to authenticated using (true);
create policy sd_levels_write on public.sd_levels for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));
create policy sd_programmes_read on public.sd_programmes for select to authenticated using (true);
create policy sd_programmes_write on public.sd_programmes for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));
create policy sd_templates_read on public.sd_form_templates for select to authenticated using (status = 'published' or (select private.is_hq()));
create policy sd_templates_write on public.sd_form_templates for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- students
create policy sd_students_read on public.sd_students for select to authenticated using (private.can_see_student(id));
create policy sd_students_insert on public.sd_students for insert to authenticated with check (private.can_edit_centre(centre_id));
create policy sd_students_update on public.sd_students for update to authenticated
  using (private.can_edit_centre(centre_id)) with check (private.can_edit_centre(centre_id));
create policy sd_student_private_read on public.sd_student_private for select to authenticated using (private.can_see_private(student_id));
create policy sd_student_private_write on public.sd_student_private for all to authenticated
  using (private.can_edit_centre(private.student_centre(student_id))) with check (private.can_edit_centre(private.student_centre(student_id)));
create policy sd_student_history_read on public.sd_student_history for select to authenticated using (private.can_see_student(student_id));
create policy sd_student_history_insert on public.sd_student_history for insert to authenticated
  with check (private.can_edit_centre(private.student_centre(student_id)) and kind = 'note');

-- families: visible to whoever sees one of the guardian's children; the parent sees their own record
create policy sd_guardians_read on public.sd_guardians for select to authenticated using (
  user_id = (select private.me()) or exists (select 1 from public.sd_student_guardians sg where sg.guardian_id = sd_guardians.id and private.can_see_student(sg.student_id)));
create policy sd_guardians_insert on public.sd_guardians for insert to authenticated with check (
  (select private.is_hq()) or exists (select 1 from public.sd_memberships m where m.user_id = (select private.me()) and m.revoked_at is null and m.role in ('centre_manager', 'office')));
create policy sd_guardians_update on public.sd_guardians for update to authenticated using (
  exists (select 1 from public.sd_student_guardians sg where sg.guardian_id = sd_guardians.id and private.can_edit_centre(private.student_centre(sg.student_id)))
  or (select private.is_hq()))
  with check (true);
create policy sd_guardian_private_read on public.sd_guardian_private for select to authenticated using (
  exists (select 1 from public.sd_student_guardians sg where sg.guardian_id = sd_guardian_private.guardian_id and private.can_see_private(sg.student_id))
  or exists (select 1 from public.sd_guardians g where g.id = guardian_id and g.user_id = (select private.me())));
create policy sd_guardian_private_write on public.sd_guardian_private for all to authenticated using (
  (select private.is_hq()) or exists (select 1 from public.sd_student_guardians sg where sg.guardian_id = sd_guardian_private.guardian_id and private.can_edit_centre(private.student_centre(sg.student_id))))
  with check ((select private.is_hq()) or exists (select 1 from public.sd_memberships m where m.user_id = (select private.me()) and m.revoked_at is null and m.role in ('centre_manager', 'office')));
create policy sd_student_guardians_read on public.sd_student_guardians for select to authenticated using (private.can_see_student(student_id));
create policy sd_student_guardians_write on public.sd_student_guardians for all to authenticated
  using (private.can_edit_centre(private.student_centre(student_id))) with check (private.can_edit_centre(private.student_centre(student_id)));

-- pick-up persons, emergency contacts, custody notes: everyone who sees the child (teachers need them at the door); office edits
create policy sd_pickup_read on public.sd_pickup_persons for select to authenticated using (private.can_see_student(student_id));
create policy sd_pickup_write on public.sd_pickup_persons for all to authenticated
  using (private.can_edit_centre(private.student_centre(student_id))) with check (private.can_edit_centre(private.student_centre(student_id)));
create policy sd_emergency_read on public.sd_emergency_contacts for select to authenticated using (private.can_see_student(student_id));
create policy sd_emergency_write on public.sd_emergency_contacts for all to authenticated
  using (private.can_edit_centre(private.student_centre(student_id))) with check (private.can_edit_centre(private.student_centre(student_id)));
create policy sd_custody_read on public.sd_custody_notes for select to authenticated using (
  private.has_role(private.student_centre(student_id), array['centre_manager', 'office', 'teacher']));
create policy sd_custody_write on public.sd_custody_notes for all to authenticated
  using (private.can_edit_centre(private.student_centre(student_id))) with check (private.can_edit_centre(private.student_centre(student_id)));

-- documents
create policy sd_documents_read on public.sd_documents for select to authenticated using (
  (student_id is not null and private.can_see_private(student_id)) or (registration_id is not null and private.can_see_registration(registration_id)));
create policy sd_documents_write on public.sd_documents for insert to authenticated with check (
  (student_id is not null and private.can_write_path('stu/' || student_id || '/x'))
  or (registration_id is not null and private.can_write_path('reg/' || registration_id || '/x')));
create policy sd_documents_update on public.sd_documents for update to authenticated using (
  (student_id is not null and private.can_edit_centre(private.student_centre(student_id)))
  or (registration_id is not null and private.can_write_path('reg/' || registration_id || '/x'))) with check (true);

-- registrations
create policy sd_reg_read on public.sd_registrations for select to authenticated using (private.can_see_registration(id));
create policy sd_reg_insert on public.sd_registrations for insert to authenticated with check (
  submitted_by = (select private.me()) and status in ('draft', 'submitted')
  and (not entered_by_staff or private.can_edit_centre(centre_id)));
create policy sd_reg_update_parent on public.sd_registrations for update to authenticated
  using (submitted_by = (select private.me()) and not entered_by_staff and status in ('draft', 'changes_requested'))
  with check (submitted_by = (select private.me()) and status in ('draft', 'submitted', 'changes_requested') and student_id is null and reviewed_by is null);
create policy sd_reg_update_staff on public.sd_registrations for update to authenticated
  using (private.can_edit_centre(centre_id)) with check (private.can_edit_centre(centre_id));

-- access requests: the teacher asks; approvers decide
create policy sd_access_read on public.sd_access_requests for select to authenticated using (
  requester_id = (select private.me()) or private.can_approve_access(student_id));
create policy sd_access_insert on public.sd_access_requests for insert to authenticated with check (
  requester_id = (select private.me()) and status = 'pending' and private.has_role(private.student_centre(student_id), array['teacher']));
create policy sd_access_decide on public.sd_access_requests for update to authenticated
  using (private.can_approve_access(student_id)) with check (private.can_approve_access(student_id));

-- needs-confirmation log and import review: HQ
create policy sd_pending_all on public.sd_pending_items for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));
create policy sd_import_all on public.sd_import_rows for all to authenticated using ((select private.is_hq())) with check ((select private.is_hq()));

-- ---------------------------------------------------------------- storage: private bucket for documents, photos and signed forms
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sd-docs', 'sd-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;
create policy sd_docs_read on storage.objects for select to authenticated using (bucket_id = 'sd-docs' and private.can_read_path(name));
create policy sd_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'sd-docs' and private.can_write_path(name));
create policy sd_docs_update on storage.objects for update to authenticated using (bucket_id = 'sd-docs' and private.can_write_path(name)) with check (bucket_id = 'sd-docs' and private.can_write_path(name));
create policy sd_docs_delete on storage.objects for delete to authenticated using (bucket_id = 'sd-docs' and private.can_write_path(name));
