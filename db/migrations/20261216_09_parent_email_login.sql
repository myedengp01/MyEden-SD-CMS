-- Parents sign in with email + password (SMS/WhatsApp dropped for now).
-- A signed-in parent is linked to guardian records with the same email, but only once Supabase has confirmed the email.
create index if not exists sd_guardians_email_idx on public.sd_guardians (lower(btrim(email))) where email <> '' and user_id is null;

create or replace function public.sd_whoami()
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_iss text := auth.jwt() ->> 'iss'; v_sub uuid := auth.uid(); v_staff boolean; v_id uuid; v_kind text;
  v_email text := coalesce(auth.jwt() ->> 'email', ''); v_phone text := coalesce(auth.jwt() ->> 'phone', ''); v_confirmed boolean := false;
begin
  if v_sub is null then raise exception 'not signed in'; end if;
  v_staff := v_iss = private.cms_issuer();
  insert into public.sd_users (issuer, sub, kind, email, phone)
  values (v_iss, v_sub, case when v_staff then 'staff' else 'parent' end, v_email, v_phone)
  on conflict (issuer, sub) do update set last_seen_at = now(),
    email = case when excluded.email <> '' then excluded.email else public.sd_users.email end,
    phone = case when excluded.phone <> '' then excluded.phone else public.sd_users.phone end
  returning id, kind into v_id, v_kind;
  if not v_staff then
    if v_phone <> '' then
      update public.sd_guardians set user_id = v_id where user_id is null and phone_norm = private.norm_phone(v_phone);
    end if;
    select (u.email_confirmed_at is not null) into v_confirmed from auth.users u where u.id = v_sub;
    if coalesce(v_confirmed, false) and v_email <> '' then
      update public.sd_guardians set user_id = v_id
      where user_id is null and email <> '' and lower(btrim(email)) = lower(btrim(v_email));
    end if;
  end if;
  return jsonb_build_object(
    'user_id', v_id, 'kind', v_kind, 'staff', v_staff,
    'email', (select email from public.sd_users where id = v_id),
    'phone', (select phone from public.sd_users where id = v_id),
    'active', (select active from public.sd_users where id = v_id),
    'children', (select count(distinct sg.student_id) from public.sd_student_guardians sg join public.sd_guardians g on g.id = sg.guardian_id
                 where g.user_id = v_id and not v_staff),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'centre_id', m.centre_id, 'centre', c.name) order by c.name nulls first)
                       from public.sd_memberships m left join public.sd_centres c on c.id = m.centre_id
                       where m.user_id = v_id and m.revoked_at is null), '[]'::jsonb),
    'consents_needed', (select coalesce(jsonb_agg(t.code order by t.sort), '[]'::jsonb) from public.sd_consent_types t
                        where t.required and t.active and not v_staff and not exists (
                          select 1 from public.sd_consents k where k.user_id = v_id and k.consent_type = t.code
                            and k.granted and k.withdrawn_at is null)));
end $function$;
