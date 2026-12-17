-- DPO contact (CLC, 17 Dec 2026) and publication of privacy notice v1.0 (EN).
-- Text changes from the reviewed draft: DPO contact filled in; "SMS delivery" -> "email delivery" (parents sign in by email);
-- language line now says Chinese and Malay versions are being prepared (only English exists so far).
update public.sd_settings set value = jsonb_build_object('name', 'CL Chong', 'role', 'Data Protection Officer, Director of Myeden Group Sdn. Bhd.',
  'email', 'myedengroup@myeden.group', 'phone', '+6016-550 1170'), updated_at = now() where key = 'dpo';

update public.sd_privacy_notices set
  body = replace(replace(replace(body,
    'Contact. Data Protection Officer: CLC, Director, Myeden Group Sdn. Bhd. Email: [to be added]. Phone: [to be added].',
    'Contact. Data Protection Officer: CL Chong, Director, Myeden Group Sdn. Bhd. Email: myedengroup@myeden.group. Phone: +6016-550 1170.'),
    '(database hosting and SMS delivery)', '(database hosting and email delivery)'),
    'This notice is available in English, Chinese and Malay. If the versions differ, the English version applies.',
    'This notice is in English. Chinese and Malay versions are being prepared; if the versions differ, the English version applies.'),
  status = 'published', published_at = now(), effective_from = current_date,
  published_by = (select m.user_id from public.sd_memberships m where m.role = 'hq_admin' and m.revoked_at is null order by m.granted_at limit 1)
where version = '1.0' and lang = 'en' and status = 'draft';
