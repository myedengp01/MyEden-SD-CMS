-- The read rule checks the row's own columns, so insert ... returning works (a lookup by id cannot see the row being inserted).
drop policy if exists sd_reg_read on public.sd_registrations;
create policy sd_reg_read on public.sd_registrations for select to authenticated using (
  (submitted_by = (select private.me()) and not entered_by_staff)
  or private.can_edit_centre(centre_id)
  or (student_id is not null and private.can_see_private(student_id)));
