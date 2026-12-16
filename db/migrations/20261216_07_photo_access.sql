-- Teachers may see a child's own photo (to recognise the child at the door); other documents still need an approved request.
create or replace function private.can_read_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_kind text := split_part(p_name, '/', 1); v_id uuid; v_sid uuid;
begin
  begin v_id := split_part(p_name, '/', 2)::uuid; exception when others then return false; end;
  select id into v_sid from public.sd_students where photo_path = p_name limit 1;
  if v_sid is not null and private.can_see_student(v_sid) then return true; end if;
  if v_kind = 'reg' then return private.can_see_registration(v_id); end if;
  if v_kind = 'stu' then return private.can_see_private(v_id); end if;
  return false;
end $$;
create index if not exists sd_students_photo_idx on public.sd_students (photo_path) where photo_path <> '';
