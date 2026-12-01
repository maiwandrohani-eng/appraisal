# 360° Performance Appraisal — Employee, Manager, Subordinate & HR

A complete 360-degree performance appraisal system built on the official
**“360-Degree Performance Evaluation” form** (appraisal period **January – July 2024**):
an employee creates their profile and completes the **whole form step by step on one
page**, and on submit it is routed **at the same time** to their **supervisor**, one
**colleague who reports to the same supervisor**, and one **direct report**. The
weighted final result goes to the **HR dashboard** with an automated
**salary-raise proposal of 1–5%**.

---

## 1. The complete form

The Self-Assessment tab reproduces the full paper form in 4 steps on one page:

| Step | Contents (from the form) |
| --- | --- |
| 1 — My Profile | Employee name, work email, position, department, phone, hire date + **identify your supervisor** |
| 2 — Competencies | **All 27 rated items in the 6 sections**, each rated on the 1–5 scale, plus **“Your comments” per section**: Quality of Work (3), Communication (3), Team Work (3), Personal Qualifications and Leadership (12), Initiative (3), Innovative Thinking (3) |
| 3 — Goals & Summary | **Goals and performance objectives** (description + criteria for measurement, up to 10), a **self-assessment option per goal** (Option 1 / 2 / 3), and the **Employee Summary Comment** |
| 4 — Review & Sign | Recap of every section and goal, routing explanation, **type your name to sign** (with date) |

Rating definitions (5 = Exceptional, 4 = Exceeds Expectations, 3 = Meets
Expectations, 2 = Below Expectations, 1 = Needs Improvement) use the exact wording
of the form. Goal options follow Appendix 2 (Option 3 = exceeds, Option 2 = meets,
Option 1 = limited progress — PIP advised).

Reviewers complete the **same complete form** about the employee — including the
**Time Spent** interaction question (Every Day … N.A.) at the top and the
confidentiality note. The **supervisor additionally completes the manager’s part of
the form** in the Manager tab: the **Manager’s Assessment option per goal**, the
**OVERALL RATING**, the **Manager Summary Comment** and the **immediate supervisor
signature** (plus the HR view shows the “Next Level Supervisor (if required)”
signature line from the org chart).

## 2. How the flow works

```
Employee (Self-Assessment tab, one page, 4 steps — the complete form)
        │  submit
        ▼  routed simultaneously to:
  ┌─────────────────┬──────────────────────┬─────────────────────┐
  │ Supervisor      │ Colleague           │ Direct report       │
  │ (Manager tab)   │ (Subordinate tab)   │ (Subordinate tab,   │
  │ + manager form  │ same supervisor     │  upward review)     │
  └─────────────────┴──────────────────────┴─────────────────────┘
        │                     │                    │
        └──────────── all reviews completed ───────┘
                        │
                        ▼
        Appraisal finalized → weighted final score (1–5)
                        │
                        ▼
        HR Dashboard → complete final appraisal of every staff member
                       + proposed salary raise 1–5%
```

- If the employee has **no colleague** under the same supervisor or **no direct
  reports**, that review is skipped (nothing is fabricated) and the weights are
  re-normalized across the available perspectives.
- Tabs depend on the signed-in role: **employees** see Self-Assessment · Manager ·
  Subordinate · History; **HR** additionally opens the HR Dashboard and the Employee
  Directory; **admins** manage the Employee Directory and Settings only.
- Reviewer identities stay **confidential**: employee-facing views (progress,
  History) show reviews **by relationship only**; HR sees identities.

## 3. Scoring and the 1–5% raise proposal

- Every participant rates the same **27 items**; each perspective gets an overall
  average (1–5) plus per-section averages shown in comparison grids.
- Default weights: **supervisor 40%, colleague 25%, upward 25%, self 10%**
  (re-normalized when a perspective is not applicable).
- Deterministic raise mapping: score < 2 → 1%, < 3 → 2%, < 3.5 → 3%, < 4.5 → 4%,
  otherwise 5%. The platform produces **recommendations only** — it never
  changes actual payroll.

## 4. Signing in and the employee directory

Every action happens inside a signed-in session (work email + password, scrypt-hashed;
HMAC-signed bearer tokens enforce role rules in every API endpoint):

- **First time?** The **First time** tab searches the HR-managed employee directory:
  type your name, pick **“This is me”**, confirm your work email, choose a password,
  complete your supervisor (if HR left it open) — and continue straight into the
  appraisal. Employees not yet in the directory are asked to ask HR to add them.
- **Returning?** Sign in with work email + password. Passwords can be changed from
  the user menu; HR/Admin can reset an employee's password from the directory.
- **Roles:** `EMPLOYEE` (appraisal tabs) · `HR` (HR Dashboard, Employee Directory,
  every final appraisal form) · `ADMIN` (Employee Directory + Settings — never the
  dashboard or appraisal forms). The HR Dashboard is **HR-only at the API level**:
  employees and admins get a 403, and the tab is hidden for them.

## 5. The Employee Directory (HR & Admin)

HR (and the admin account) manage the directory from its own tab:

- **Add employee** — name, work email, position, department, supervisor, hire date.
  The new employee appears immediately and activates their own account by finding
  their name on the sign-in screen.
- **Import CSV** — upload a file or paste rows (Full Name, Email, Position,
  Department, Phone, Hire Date, Supervisor Email). Existing emails are skipped,
  never duplicated; a template CSV can be downloaded.
- **Export CSV** — downloads the whole directory (`Employee Code, Full Name, Work
  Email, Position, Department, Phone, Hire Date, Supervisor, HR Staff, Account
  Status, Appraisal Status`) as `inara-employee-directory-<date>.csv`.
- **Edit** — HR-owned fields (name, email, position, department, supervisor, HR
  flag). Employees self-manage only phone, hire date and supervisor (Step 1 of the
  form); their name/email/position/department are read-only there.
- **Reset password / Remove** — reset back to the default password, or delete an
  employee without appraisal history (employees with records are protected).
- Per-row status: account **Activated / Not activated** and the current-period
  appraisal status (Not started / Draft / In 360° review / Completed).

## 6. The HR Dashboard

Visible **only to the HR role**. HR (Omar Faris, HR Director) checks the
**final appraisals of all staff**:

- Stat cards: employees, in 360° review, completed, not started, average final
  score, average proposed raise.
- Filterable table with **Self / Supervisor / Colleague / Upward / Final / Raise /
  Overall / Status** columns per employee per period.
- Clicking a row opens the **complete final appraisal**: all perspective scores,
  the section-by-section comparison grid, the goals table with self **and**
  manager options, employee and manager summary comments, the overall rating,
  every reviewer’s per-section comments (with Time Spent), and the full
  signature block (Employee / Immediate Supervisor / Next Level Supervisor).

## 7. Demo organization

Sign in as any account (one-click buttons on the login screen; employee default
password `inara2024`, admin `admin2024`):

| Employee | Role in the demo |
| --- | --- |
| Maya Tannous (Senior Case Officer) | Supervisor + colleague + direct report — the full round trip; carries a completed “June – December 2023” cycle in History; current form not yet started, so you can complete it yourself |
| Hala Saab (Programs Manager) | Supervisor of Maya and Youssef — their submissions land in her Manager tab (Youssef’s is waiting) |
| Youssef Amin (Case Officer) | Colleague reviewer; his own current appraisal awaits review (no direct reports → upward review not applicable) |
| Nour Farah (Junior Case Officer) | Maya’s direct report — upward reviewer |
| **Omar Faris (HR Director — HR badge)** | Works in the HR Dashboard — final appraisals of all staff and raise proposals; also manages the Employee Directory |
| **Administrator (admin@inara-demo.org / admin2024)** | Manages the Employee Directory (add/import/export) and Settings; cannot see the dashboard or any appraisal form |
| Amina Rahman (Executive Director) | Top of the reporting line |
| Rana Haddad (Communications Officer) | In the directory but **not activated** — try the “First time” tab: search her name, set a password, continue |

Suggested demo sequence: act as Maya → complete steps 1–4 of the full form and
submit → switch to Hala (Manager tab) and Youssef/Nour (Subordinate tab) to
complete the three reviews → sign in as Omar (HR) to open the finalized appraisal
and the 1–5% raise proposal on the HR dashboard → sign in as the Administrator and
export the employee directory as CSV.

## 8. Architecture

- **Frontend:** Next.js 16 (App Router) + TypeScript 5 + Tailwind CSS 4 + shadcn/ui,
  single `/` route with role-based tabs and a dedicated sign-in screen.
- **Backend:** Next.js route handlers — auth (`/api/auth/login`, `/auth/me`,
  `/auth/password`, `/auth/activate`, `/auth/lookup`), directory (`/api/employees`
  GET/POST/PATCH/DELETE, `/api/employees/export`, `/api/employees/import`,
  `/api/employees/reset-password`, `/api/admin/reset`) and appraisal
  (`/api/appraisals`, `/api/appraisals/submit`, `/api/reviews`, `/api/reviews/[id]`,
  `/api/history`, `/api/hr` — HR-only). Every endpoint enforces the signed session
  and role rules server-side.
- **Database:** Prisma ORM on SQLite. Models: `Employee` (directory + reporting
  line), `User` (email, scrypt passwordHash, role EMPLOYEE/HR/ADMIN, one-to-one
  with an employee), `Appraisal` (employee part + manager part of the form),
  `Review` (each reviewer’s Time Spent, 27-item ratings and per-section comments).
- **Key libraries:** `src/lib/constants.ts` (the complete form structure — 6
  sections / 27 items, rating definitions, goal options, Time Spent options,
  weights, raise mapping), `src/lib/scoring.ts` (weighted final score with
  re-normalization), `src/lib/auth.ts` (passwords, session tokens, role guards),
  `src/lib/seed.ts` (demo organization + accounts, idempotent).

## 9. Verified behavior

- API end-to-end suite (`scripts/api-e2e.py`): **56/56 checks** — login (wrong
  password rejected) for all three roles, session restore, 401 without token and
  403 for out-of-role access (employee/admin on the HR dashboard, employee on
  directory export), directory add/import/export/edit/reset-password/delete rules
  (history-protected), first-time activation with duplicate rejection, incomplete
  forms rejected (missing items, missing goal fields, missing Time Spent, missing
  manager parts), submit routes to all three reviewers at once, auto-finalization
  with final score + raise, confidential identities in employee views, HR-only
  reviewer identities, password change.
- Browser-verified (agent-browser): the sign-in screen with Sign in / First time
  tabs and one-click demo accounts, HR dashboard with the complete final-appraisal
  dialog (section comparison, goals, comments, signatures, +4% raise) and the CSV
  export toast, employee tab visibility (no HR Dashboard, no Directory), admin tab
  visibility (Directory + Settings only), the full first-time activation by name
  search (“This is me” → password → straight into Step 1 with HR-managed fields
  read-only), admin demo reset, zero console errors.
- `eslint .` passes with zero errors and warnings.

## 10. Notes

- Authentication is prototype-grade by design: scrypt-hashed passwords and
  HMAC-signed bearer tokens stored in localStorage. Before production use, add
  httpOnly-cookie sessions (e.g. NextAuth) with a real `AUTH_SECRET`, and remove
  the demo-credentials panel from the sign-in screen.
- The current appraisal period is defined in `src/lib/constants.ts`
  (`January – July 2024` — matching the form); one appraisal per employee per
  period.
- Demo data is seeded automatically on first request; to start fresh, sign in as
  admin → Settings → **Reset demo data** (or `bun run scripts/reset-db.ts` and
  restart the dev server).
