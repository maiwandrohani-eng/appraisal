# INARA 360° Performance Appraisal Platform

A complete, login-based 360-degree performance appraisal system built on the official
**"360-Degree Performance Evaluation" form** (appraisal period **January – July 2024**).

* **Every employee signs in** — first time by searching their name in the HR-managed
  employee directory, afterwards with their work email + password.
* **Roles**: Employee · HR · Admin. Only **HR** sees the HR Dashboard and the final
  appraisal forms of all staff.
* **HR manages the employee directory** — add employees, import them from CSV, and
  **export the whole directory as CSV**.
* On submit, the complete self-assessment form is routed **simultaneously** to the
  employee's supervisor, one colleague sharing the same supervisor, and one direct
  report. When all reviews are in, the appraisal is finalized with a weighted final
  score and an automated **salary-raise proposal of 1–5%**.

## How to run

```bash
bun run dev        # http://localhost:3000  (dev server auto-starts in the sandbox)
bun run lint       # ESLint
bun run db:push    # apply the Prisma schema to SQLite (db/custom.db)
python3 scripts/api-e2e.py   # 56-check API end-to-end suite (auth, roles, full cycle)
```

Demo data seeds itself on first request. To start over: sign in as admin → Settings →
**Reset demo data** (or `bun run scripts/reset-db.ts` + restart).

## How each employee logs in

| Who | How |
| --- | --- |
| **Employee (first time)** | Open the app → **First time** tab → **search your name** in the directory → "This is me" → set work email + password → continue straight into your appraisal. |
| **Employee (returning)** | Sign in with work email + password (default demo password `inara2024`, changeable from the user menu). |
| **HR** | Sign in as the HR staff member (e.g. `omar.faris@inara-demo.org` / `inara2024`) — sees the **HR Dashboard**, the **Employee Directory** and their own appraisal tabs. |
| **Admin** | `admin@inara-demo.org` / `admin2024` — manages the **Employee Directory** (add/import/export/edit/reset password/delete) and **Settings**. Sees **no** dashboard and no appraisal forms. |

Demo accounts (also shown with one-click sign-in on the login screen):

| Account | Email | Password | Role |
| --- | --- | --- | --- |
| Maya Tannous | maya.tannous@inara-demo.org | inara2024 | Employee (full round-trip demo) |
| Hala Saab | hala.saab@inara-demo.org | inara2024 | Employee (supervisor of Maya/Youssef) |
| Youssef Amin | youssef.amin@inara-demo.org | inara2024 | Employee (colleague reviewer) |
| Nour Farah | nour.farah@inara-demo.org | inara2024 | Employee (upward reviewer) |
| Amina Rahman | amina.rahman@inara-demo.org | inara2024 | Employee (top of reporting line) |
| **Omar Faris** | omar.faris@inara-demo.org | inara2024 | **HR** (HR Director) |
| **Administrator** | admin@inara-demo.org | admin2024 | **Admin** |
| Rana Haddad | (not activated) | — | In the directory, no account yet — use the **First time** tab to activate |

## What each role sees

| Tab | Employee | HR | Admin |
| --- | --- | --- | --- |
| HR Dashboard (final appraisals of all staff + 1–5% raise) | — | yes | — |
| Employee Directory (add / import / export CSV / edit / reset password) | — | yes | yes |
| Self-Assessment · Manager · Subordinate · History | yes | yes | — |
| Settings (demo reset) | — | — | yes |

Security rules are enforced **in the API**, not only in the UI: every data endpoint
requires a signed session token, `/api/hr` is HR-only, directory mutations and CSV
export are HR/Admin-only, and employees can only read/write their own appraisal data.

## Architecture

- **Frontend:** Next.js 16 (App Router) + TypeScript 5 + Tailwind CSS 4 + shadcn/ui,
  single `/` route with role-based tabs and a dedicated sign-in screen.
- **Auth:** `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/password`
  (change), `POST /api/auth/activate` (first-time, name → account), `GET /api/auth/lookup`
  (public directory search for activation). Passwords are scrypt-hashed; sessions are
  HMAC-signed bearer tokens stored in localStorage (`src/lib/auth.ts`).
- **Appraisal APIs:** `/api/appraisals` (drafts), `/api/appraisals/submit`
  (full-form validation + simultaneous 360° routing), `/api/reviews`,
  `/api/reviews/[id]` (complete reviewer form incl. manager parts + auto-finalization),
  `/api/history`, `/api/hr` (HR-only).
- **Directory APIs:** `/api/employees` (GET list, POST add, PATCH edit, DELETE),
  `/api/employees/export` (CSV download), `/api/employees/import` (bulk CSV),
  `/api/employees/reset-password`, `/api/admin/reset` (reseed demo).
- **Database:** Prisma ORM on SQLite (`db/custom.db`). Models: `Employee` (directory,
  reporting line, isHR), `User` (email, scrypt passwordHash, role EMPLOYEE/HR/ADMIN,
  linked to an employee), `Appraisal` (employee part + manager part of the form),
  `Review` (one per relationship per appraisal).
- **Key libraries:** `src/lib/constants.ts` (complete form structure — 6 sections /
  27 items, rating definitions, goal options, Time Spent options, weights, raise
  mapping), `src/lib/scoring.ts` (weighted final score with re-normalization),
  `src/lib/auth.ts` (passwords, tokens, role guards), `src/lib/seed.ts` (demo
  organization + accounts, idempotent).

## Verified behavior

- `scripts/api-e2e.py`: **56/56 checks** — login/401/403 for all roles, session
  restore, HR-only dashboard, directory export/import/add/edit/reset/delete rules,
  first-time activation (duplicate rejected), complete 360° cycle (Maya → Hala +
  Youssef + Nour, manager part validation, auto-finalization with final score and
  1–5% raise), confidential reviewer identities in employee views, password change.
- Browser-verified with agent-browser: sign-in screen, HR dashboard + final-appraisal
  dialog + CSV export toast, employee tab visibility (no HR tab), admin tab visibility
  (no dashboard), full first-time activation by name search, admin demo reset, and a
  clean console.
- `eslint .` passes with zero errors and warnings.

## Notes

- The sign-in screen lists the demo credentials for convenience — remove the demo
  panel before production use and swap the HMAC demo secret (`AUTH_SECRET`) for a
  real secret plus httpOnly-cookie sessions (e.g. NextAuth).
- The current appraisal period is defined in `src/lib/constants.ts`
  (`January – July 2024` — matching the form); one appraisal per employee per period.
- See `INARA-360-Platform-Documentation.md` for the full feature walkthrough.
