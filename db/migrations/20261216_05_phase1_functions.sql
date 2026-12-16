-- MyEden SD@CMS — phase 1 functions: create a student with family, approve a registration, apply an import row,
-- and link a parent's app account to their children by phone number.

-- p_child: student fields + mykid_no / birth_cert_no / nationality; p_guardians: [{relationship, full_name, ic_passport, phone,
-- email, occupation, is_primary, can_pickup}]; p_pickups: [{full_name, relationship, phone, ic_last4}]; p_emergency: [{full_name,
-- relationship, phone}]. A guardian with the same phone number and name as an existing one is reused, so siblings share a family.
create or replace function private.create_student(p_centre uuid, p_status text, p_child jsonb, p_guardians jsonb,
                                                  p_pickups jsonb, p_emergency jsonb, p_source text, p_import_ref text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_sid uuid; v_gid uuid; g jsonb; x jsonb; i int := 0; v_norm text;
begin
  insert into public.sd_students (full_name, name_zh, gender, dob, home_language, address, postcode, state, school, medical_notes,
    allergies, special_needs, status, centre_id, level_code, programme_codes, enrolled_on, left_on, left_reason, source, import_ref, created_by)
  values (trim(p_child ->> 'full_name'), coalesce(p_child ->> 'name_zh', ''), coalesce(nullif(p_child ->> 'gender', ''), ''),
    nullif(p_child ->> 'dob', '')::date, coalesce(p_child ->> 'home_language', ''), coalesce(p_child ->> 'address', ''),
    coalesce(p_child ->> 'postcode', ''), coalesce(p_child ->> 'state', ''), coalesce(p_child ->> 'school', ''),
    coalesce(p_child ->> 'medical_notes', ''), coalesce(p_child ->> 'allergies', ''), coalesce(p_child ->> 'special_needs', ''),
    p_status, p_centre, nullif(p_child ->> 'level_code', ''),
    coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(p_child -> 'programme_codes', '[]'::jsonb)) v), '{}'),
    coalesce(nullif(p_child ->> 'enrolled_on', '')::date, current_date), nullif(p_child ->> 'left_on', '')::date,
    coalesce(p_child ->> 'left_reason', ''), coalesce(p_source, ''), p_import_ref, private.me())
  returning id into v_sid;
  insert into public.sd_student_private (student_id, mykid_no, birth_cert_no, nationality)
  values (v_sid, coalesce(p_child ->> 'mykid_no', ''), coalesce(p_child ->> 'birth_cert_no', ''), coalesce(p_child ->> 'nationality', ''));

  for g in select * from jsonb_array_elements(coalesce(p_guardians, '[]'::jsonb)) loop
    continue when coalesce(trim(g ->> 'full_name'), '') = '';
    i := i + 1; v_norm := private.norm_phone(g ->> 'phone'); v_gid := null;
    if v_norm <> '' then
      select id into v_gid from public.sd_guardians where phone_norm = v_norm and lower(full_name) = lower(trim(g ->> 'full_name')) limit 1;
    end if;
    if v_gid is null then
      insert into public.sd_guardians (full_name, phone, email, address, occupation)
      values (trim(g ->> 'full_name'), coalesce(g ->> 'phone', ''), coalesce(g ->> 'email', ''), coalesce(g ->> 'address', p_child ->> 'address', ''),
              coalesce(g ->> 'occupation', ''))
      returning id into v_gid;
      insert into public.sd_guardian_private (guardian_id, ic_passport) values (v_gid, coalesce(g ->> 'ic_passport', ''));
    end if;
    insert into public.sd_student_guardians (student_id, guardian_id, relationship, is_primary, can_pickup, sort)
    values (v_sid, v_gid, coalesce(nullif(g ->> 'relationship', ''), 'guardian'), coalesce((g ->> 'is_primary')::boolean, i = 1),
            coalesce((g ->> 'can_pickup')::boolean, true), i)
    on conflict do nothing;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(p_pickups, '[]'::jsonb)) loop
    continue when coalesce(trim(x ->> 'full_name'), '') = '';
    insert into public.sd_pickup_persons (student_id, full_name, relationship, phone, ic_last4, photo_path)
    values (v_sid, trim(x ->> 'full_name'), coalesce(x ->> 'relationship', ''), coalesce(x ->> 'phone', ''), coalesce(x ->> 'ic_last4', ''), coalesce(x ->> 'photo_path', ''));
  end loop;
  i := 0;
  for x in select * from jsonb_array_elements(coalesce(p_emergency, '[]'::jsonb)) loop
    continue when coalesce(trim(x ->> 'full_name'), '') = '' or coalesce(trim(x ->> 'phone'), '') = '';
    i := i + 1;
    insert into public.sd_emergency_contacts (student_id, full_name, relationship, phone, sort)
    values (v_sid, trim(x ->> 'full_name'), coalesce(x ->> 'relationship', ''), trim(x ->> 'phone'), i);
  end loop;
  return v_sid;
end $$;
revoke all on function private.create_student(uuid, text, jsonb, jsonb, jsonb, jsonb, text, text) from public, anon, authenticated;

-- office approves a submitted registration: creates the student and family, moves documents onto the student
create or replace function public.sd_approve_registration(p_reg uuid, p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.sd_registrations; v_sid uuid; v_photo text;
begin
  select * into r from public.sd_registrations where id = p_reg for update;
  if r.id is null then raise exception 'Registration not found'; end if;
  if not private.can_edit_centre(r.centre_id) then raise exception 'Only the centre manager, office or HQ can approve registrations'; end if;
  if r.status <> 'submitted' then raise exception 'Only a submitted registration can be approved (this one is %)', r.status; end if;
  v_sid := private.create_student(r.centre_id, 'enrolled', coalesce(r.data -> 'child', '{}'::jsonb), r.data -> 'guardians',
                                  r.data -> 'pickups', r.data -> 'emergency', case when r.entered_by_staff then 'office' else 'online' end, null);
  update public.sd_documents set student_id = v_sid where registration_id = p_reg;
  select storage_path into v_photo from public.sd_documents where registration_id = p_reg and kind = 'photo_child' order by created_at desc limit 1;
  if v_photo is not null then update public.sd_students set photo_path = v_photo where id = v_sid; end if;
  -- link the parent who registered online to the new family
  if not r.entered_by_staff and r.submitted_by is not null then
    update public.sd_guardians g set user_id = r.submitted_by
    from public.sd_student_guardians sg
    where sg.guardian_id = g.id and sg.student_id = v_sid and g.user_id is null
      and g.phone_norm = (select private.norm_phone(u.phone) from public.sd_users u where u.id = r.submitted_by);
    if coalesce((r.data -> 'consents' ->> 'media'), '') <> '' then
      insert into public.sd_consents (user_id, child_id, consent_type, granted, method, recorded_by)
      values (r.submitted_by, v_sid, 'photo_marketing', (r.data -> 'consents' ->> 'media')::boolean, 'app', private.me());
    end if;
  end if;
  update public.sd_registrations set status = 'approved', student_id = v_sid, reviewed_by = private.me(), reviewed_at = now(),
    review_note = coalesce(p_note, ''), updated_at = now() where id = p_reg;
  return v_sid;
end $$;
revoke all on function public.sd_approve_registration(uuid, text) from public, anon;
grant execute on function public.sd_approve_registration(uuid, text) to authenticated;

-- HQ applies one reviewed import row (the app prepares the child, guardians and decision from the Excel row)
create or replace function public.sd_apply_import_row(p_row uuid, p_centre uuid, p_status text, p_child jsonb, p_guardians jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.sd_import_rows; v_sid uuid;
begin
  if not private.is_hq() then raise exception 'Only HQ can apply imported records'; end if;
  select * into r from public.sd_import_rows where id = p_row for update;
  if r.id is null then raise exception 'Import row not found'; end if;
  if r.status = 'applied' then raise exception 'This row was already applied'; end if;
  if p_status not in ('enrolled', 'withdrawn', 'on_hold', 'graduated') then raise exception 'Unknown status %', p_status; end if;
  v_sid := private.create_student(p_centre, p_status, p_child, p_guardians, '[]'::jsonb, '[]'::jsonb, 'import', r.batch || '#' || r.row_no);
  update public.sd_import_rows set status = 'applied', student_id = v_sid, decided_by = private.me(), decided_at = now() where id = p_row;
  return v_sid;
end $$;
revoke all on function public.sd_apply_import_row(uuid, uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.sd_apply_import_row(uuid, uuid, text, jsonb, jsonb) to authenticated;

-- who am I: also links a parent's account to guardian records with the same phone number, and counts their children
create or replace function public.sd_whoami() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_iss text := auth.jwt() ->> 'iss'; v_sub uuid := auth.uid(); v_staff boolean; v_id uuid; v_kind text;
  v_email text := coalesce(auth.jwt() ->> 'email', ''); v_phone text := coalesce(auth.jwt() ->> 'phone', '');
begin
  if v_sub is null then raise exception 'not signed in'; end if;
  v_staff := v_iss = private.cms_issuer();
  insert into public.sd_users (issuer, sub, kind, email, phone)
  values (v_iss, v_sub, case when v_staff then 'staff' else 'parent' end, v_email, v_phone)
  on conflict (issuer, sub) do update set last_seen_at = now(),
    email = case when excluded.email <> '' then excluded.email else public.sd_users.email end,
    phone = case when excluded.phone <> '' then excluded.phone else public.sd_users.phone end
  returning id, kind into v_id, v_kind;
  if not v_staff and v_phone <> '' then
    update public.sd_guardians set user_id = v_id where user_id is null and phone_norm = private.norm_phone(v_phone);
  end if;
  return jsonb_build_object(
    'user_id', v_id, 'kind', v_kind, 'staff', v_staff,
    'email', (select email from public.sd_users where id = v_id),
    'phone', (select phone from public.sd_users where id = v_id),
    'active', (select active from public.sd_users where id = v_id),
    'children', (select count(distinct sg.student_id) from public.sd_student_guardians sg join public.sd_guardians g on g.id = sg.guardian_id
                 where g.user_id = v_id and not v_staff),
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
