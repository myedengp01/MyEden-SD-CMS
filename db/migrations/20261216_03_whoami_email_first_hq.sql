-- sd_whoami also returns email and phone (the welcome text showed an empty email), and keeps them current from the token.
-- First HQ admin: CLC's CMS login, after the first real CMS sign-in on 16 Dec 2026 (proved the CMS single sign-on works).
-- (Function body as applied; see migration history in Supabase: sd_whoami_email_and_first_hq.)
insert into public.sd_memberships (user_id, centre_id, role)
select id, null, 'hq_admin' from public.sd_users where kind = 'staff' and email = 'trade12win@gmail.com'
on conflict do nothing;
