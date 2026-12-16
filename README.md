# MyEden SD@CMS

MyEden Student Database & Central Management System: students, families, attendance, parent app and centre management for
Eden Childcare, Taska Genius Eden, Tadika Genius Eden and Tadika Happy Dino. Idea PRI-032 in the MyEden Group CMS repo.

- App: https://myedengp01.github.io/MyEden-SD-CMS/ (installable on phones)
- Database: Supabase project **MyEden SD@CMS** (ap-southeast-1), separate from the CMS so children's data stays apart from staff and payroll data.
- Staff sign in with their **CMS login** (the project trusts CMS tokens as a custom OIDC provider; on this origin the CMS session is shared).
  Being signed in gives no access until HQ or a centre manager gives a role at a centre.
- Parents sign in with their **mobile number and an SMS code** (needs an SMS provider in Supabase Auth).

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

## Change log
- **v2026.12.16-15:10** — Phase 1: students and families. Student records (ID SID-MMYY-00000, serial continues across years), guardians, pick-up persons, emergency contacts, custody notices, health notes, status/centre/level history. Online registration for parents (camera photos, signature, signed PDF of the T&C, indemnity and media consent on the chosen centre's letterhead) and office entry, with HQ/centre review (approve, request changes, reject). Documents and ID numbers are private: teachers ask for access, HQ approves (7 days by default; settings let HQ change the days and allow centre managers to approve). Excel import from the previous system: each row is checked (age from date of birth or IC, centre by age, level against Standard) and applied only after review. Versioned form templates per centre, levels and programmes lists, and a "needs confirmation" log.
- **v2026.12.16-13:41** — Phase 0: database foundation (companies, centres with editable fee-receiving company, staff roles per centre, privacy
  notices, consents, audit trail, breach log with 72-hour deadline, data requests with 21-day due date; row-level security on every table,
  tested with made-up users), and the app shell: sign-in (parents by SMS code, staff by CMS login), HQ pages for centres, staff access,
  privacy and consent, breach log, data requests, audit trail and DPO settings; parent pages for consent and data requests.
