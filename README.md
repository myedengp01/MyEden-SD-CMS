# MyEden SD@CMS

MyEden Student Database & Central Management System: students, families, attendance, parent app and centre management for
Eden Childcare, Taska Genius Eden, Tadika Genius Eden and Tadika Happy Dino. Idea PRI-032 in the MyEden Group CMS repo.

- App: https://myedengp01.github.io/MyEden-SD-CMS/ (installable on phones)
- Database: Supabase project **MyEden SD@CMS** (ap-southeast-1), separate from the CMS so children's data stays apart from staff and payroll data.
- Staff sign in with their **CMS login** (the project trusts CMS tokens as a custom OIDC provider; on this origin the CMS session is shared).
  Being signed in gives no access until HQ or a centre manager gives a role at a centre.
- Parents sign in with **email and password** (confirm-email link, forgot-password link). Emails go through Resend SMTP from `noreply@mail.myeden.group`, with the project's own Resend key. Wording: `docs/email-templates.md`. SMS / WhatsApp codes are dropped for now.

**Never commit** children's or families' data, staff personal data, or keys other than the public publishable key.

## Phases (PRI-032)
0. Foundation and PDPA ✓
1. Students, families, admissions ← current (built, in review)
2. Attendance and daily care
3. Parent app and communication
4. Fees and payments
5. Learning and progress
6. Courses, timetable and tuition
7. Growth and reports
8. Student app and learning games

## Links
- Management (staff): https://myedengp01.github.io/MyEden-SD-CMS/
- Parents app: https://myedengp01.github.io/MyEden-SD-CMS/parents/

## Change log
- **v2026.12.17-14:10** — Fix: error messages (red pop-ups) showed as an empty pink box because their text was the same pink; now white text on a deeper red, on one line where it fits.
- **v2026.12.17-14:00** — Show / hide password: an eye button in every password box (staff sign-in, parent sign-in, create account, choose a new password); what was typed stays.
- **v2026.12.17-13:55** — Separate login pages: the main link shows only **Staff sign-in** (with a "Go to the Parents app" button for parents who land there); the Parents app shows only **Parent sign-in**. A parent already signed in on the device, or a parent's email link (confirm / reset password) opened on the staff page, is sent on to the Parents app.
- **v2026.12.17-11:05** — Spinning SD@CMS logo like the CMS: the design-24 sticker turns as a 3D coin (front and back faces, rim for thickness, soft glow) in the sidebar and on the sign-in screens; blue for management, orange in the Parents app. Hover pauses it; a click gives it a quick double flip.
- **v2026.12.17-10:45** — New icons (design 24, glossy sticker): blue **SD@CMS** for management, orange **SD@CMS Parents** for parents. Separate installable Parents app at `/parents/` (own name, icon, orange theme; parent sign-in only, ignores any staff CMS session on the device). The main app now opens on the staff sign-in, with a link to the Parents app on the parent tab. Icon sets: `assets/icons/` (management) and `parents/icons/` (parents), each with round icons, maskable icons on a light background and an iPhone icon on white.
- **17 Dec 2026 (database only)** — Privacy notice v1.0 (EN) published with the DPO contact (CL Chong, myedengroup@myeden.group, +6016-550 1170); parents can now get past the consent screen. Migration `20261217_10_publish_privacy_notice.sql`.
- **v2026.12.16-17:45** — Update prompt like the CMS: when a new version is published while the app is open, a bar offers **Reload now** (or Later). Checked when the app comes back to the front and every 15 minutes; on the registration form it warns that reloading clears the form. Home page text updated.
- **v2026.12.16-17:35** — Parents sign in with email and password instead of SMS: create account (confirmation email), sign in, forgot password and choose-a-new-password after the email link; expired links explained. A parent is linked to their children by the father's/mother's email on the record, only once the email is confirmed (letter case and spaces ignored), as well as by phone. Migration `20261216_09_parent_email_login.sql` (applied; tested with made-up accounts, rolled back).
- **v2026.12.16-15:10** — Phase 1: students and families. Student records (ID SID-MMYY-00000, serial continues across years), guardians, pick-up persons, emergency contacts, custody notices, health notes, status/centre/level history. Online registration for parents (camera photos, signature, signed PDF of the T&C, indemnity and media consent on the chosen centre's letterhead) and office entry, with HQ/centre review (approve, request changes, reject). Documents and ID numbers are private: teachers ask for access, HQ approves (7 days by default; settings let HQ change the days and allow centre managers to approve). Excel import from the previous system: each row is checked (age from date of birth or IC, centre by age, level against Standard) and applied only after review. Versioned form templates per centre, levels and programmes lists, and a "needs confirmation" log.
- **v2026.12.16-13:41** — Phase 0: database foundation (companies, centres with editable fee-receiving company, staff roles per centre, privacy
  notices, consents, audit trail, breach log with 72-hour deadline, data requests with 21-day due date; row-level security on every table,
  tested with made-up users), and the app shell: sign-in (parents by SMS code, staff by CMS login), HQ pages for centres, staff access,
  privacy and consent, breach log, data requests, audit trail and DPO settings; parent pages for consent and data requests.
