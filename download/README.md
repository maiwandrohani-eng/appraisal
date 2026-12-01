# INARA 360° Performance Appraisal Platform

INARA is an employee performance and development platform with configurable
half-year cycles, goal planning, self-assessments, 360° reviews, HR reporting,
salary recommendations, sign-offs, and anonymous feedback.

## Run locally

The Prisma schema targets PostgreSQL. Configure `DATABASE_URL` and `DIRECT_URL`
for your database, then apply the schema and start the app:

```bash
npm install
npx prisma db push
npm run dev
```

`SEED_DEMO_DATA=true` enables demo data and the demo reset control. Keep it off
for real employee data. `AUTH_SECRET` must be a random value with at least 32
characters in production. See `.env.example` for the available settings.

## Roles and features

- **Employees and supervisors:** personal goals, self-assessment, assigned
  supervisor/colleague/upward reviews, history, sign-offs, team overview, and
  anonymous feedback.
- **HR:** employee directory, appraisal dashboard, goal-plan follow-up, reports,
  audit log, review reassignment, and raise decisions.
- **Administrators:** employee directory and system settings.

Review identities and comments stay hidden from the employee until the appraisal
is complete. Salary-raise proposals are HR-only. HR password resets issue a
unique temporary password rather than a shared default.

## Appraisal cycles

HR creates and advances H1/H2 cycles. Goal planning and appraisal deadlines are
managed per cycle; cycle labels and dates are generated from the selected year.

## Database backups

On Supabase Pro, Supabase takes daily database backups and retains seven days.
Check restore points in **Supabase → Database → Backups**. The administrator
screen can also download a portable app archive; save that file separately if
you need an off-site copy. Restoring an app archive replaces current database
records.

## Useful commands

```bash
npm run lint
npm run build
python3 scripts/api-e2e.py
```

## Architecture

- Next.js App Router, TypeScript, Tailwind CSS, and React.
- Prisma with PostgreSQL (the schema includes employees, users, cycles, goals,
  appraisals, reviews, feedback, notifications, and audit records).
- Passwords use scrypt. Browser sessions use expiring, eight-hour HttpOnly
  cookies; API clients may use short-lived signed bearer tokens.
- Route handlers enforce role and employee ownership checks on the server.

Demo login details are only for databases seeded with `SEED_DEMO_DATA=true`:

| Account | Email | Demo password | Role |
| --- | --- | --- | --- |
| Maya Tannous | `maya.tannous@inara-demo.org` | `inara2024` | Employee |
| Hala Saab | `hala.saab@inara-demo.org` | `inara2024` | Supervisor |
| Omar Faris | `omar.faris@inara-demo.org` | `inara2024` | HR |
| Administrator | `admin@inara-demo.org` | `admin2024` | Admin |

Never use demo credentials with real employee data.
