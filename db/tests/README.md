# Database tests

Permission tests for phase 0 run as one DO block that signs in as made-up users (teacher, centre manager, HQ, parent,
a parent with a fake HQ row, anonymous) and ends with RAISE EXCEPTION so every change is rolled back.

Result on 16 Dec 2026 (all expected):
teacher: sees own membership only, no audit, cannot edit centres or log breaches ·
centre manager (Tadika Happy Dino): can give teacher role at own centre, not at another centre, cannot give HQ ·
HQ: edits centres and fee company, breach deadline set to 72 hours, audit rows written ·
parent: first sign-in creates a parent row, needs the two required consents, can record own consent only, can make a data request,
sees nothing else · parent with a fake HQ row: not treated as HQ · anonymous: no access.
