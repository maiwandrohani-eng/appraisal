import { db } from '@/lib/db'
import type { Goal, PlannedGoal, Ratings, SectionComments } from '@/lib/constants'
import { createCycle } from '@/lib/cycles'
import { setCeo } from '@/lib/settings'
import { computeFinalResult } from '@/lib/scoring'
import { DEFAULT_EMPLOYEE_PASSWORD, hashPassword } from '@/lib/auth'

// Demo organization — seeded once on first request (idempotent).
// Maya is the round-trip demo employee: she has a supervisor (Hala),
// a colleague under the same supervisor (Youssef) and a direct report
// (Nour), so her submission triggers the full 360° routing.
// Omar Faris is the HR Director who works in the HR Dashboard.
// Rana Haddad is in the directory but has NOT activated her account yet —
// she demonstrates the "find your name in the directory" first-time flow.
const ADMIN_EMAIL = 'admin@inara-demo.org'
const UNACTIVATED_EMAILS = ['rana.haddad@inara-demo.org']

// Demo mode (SEED_DEMO_DATA=true): an empty database is filled with the demo
// organization and the admin can reset it. In production (the default) the
// database is never filled or wiped automatically — the first administrator
// is created from ADMIN_EMAIL / ADMIN_PASSWORD instead.
export const DEMO_MODE = process.env.SEED_DEMO_DATA === 'true'

// Settings typed with quotes in a hosting dashboard keep the quotes; strip them.
const unquote = (v: string | undefined) => (v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2')

// Checked on every sign-in (one indexed query) — not cached, so it still works
// after the database is cleared while servers are running.
async function ensureBootstrapAdmin(): Promise<void> {
  const existing = await db.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } })
  if (!existing) {
    const email = unquote(process.env.ADMIN_EMAIL).toLowerCase()
    const password = unquote(process.env.ADMIN_PASSWORD)
    if (!email || password.length < 10) {
      console.warn('[setup] No administrator yet: set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) to create one.')
      return
    }
    await db.user.create({ data: { email, passwordHash: hashPassword(password), role: 'ADMIN' } })
    console.log(`[setup] Created the first administrator account: ${email}`)
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!DEMO_MODE) return ensureBootstrapAdmin()
  // Fast path: demo data and accounts are present. Cheap checks so the
  // app also recovers when the database was wiped from outside.
  const count = await db.employee.count()
  if (count > 0) {
    const adminExists = await db.user.findUnique({ where: { email: ADMIN_EMAIL }, select: { id: true } })
    if (adminExists) return
  }
  if (count === 0) await seedDemoData()
  await ensureUnactivatedHire()
  await ensureAccounts()
}

// Wipe everything and rebuild the pristine demo organization (admin reset).
export async function reseedAll(): Promise<void> {
  if (!DEMO_MODE) throw new Error('Demo reset is disabled (SEED_DEMO_DATA is not true).')
  await db.review.deleteMany()
  await db.appraisal.deleteMany()
  await db.goalPlan.deleteMany()
  await db.cycle.deleteMany()
  await db.feedback.deleteMany()
  await db.developmentItem.deleteMany()
  await db.setting.deleteMany()
  await db.notification.deleteMany()
  await db.emailOutbox.deleteMany()
  await db.auditLog.deleteMany()
  await db.passwordReset.deleteMany()
  await db.user.deleteMany()
  await db.employee.deleteMany()
  await seedDemoData()
  await ensureUnactivatedHire()
  await ensureAccounts()
}

// Ensure the directory holds one not-yet-activated employee so the
// first-time "search your name" flow can be tried immediately.
async function ensureUnactivatedHire(): Promise<void> {
  const email = UNACTIVATED_EMAILS[0]
  const existing = await db.employee.findUnique({ where: { email } })
  if (existing) return
  const amina = await db.employee.findUnique({ where: { email: 'amina.rahman@inara-demo.org' } })
  // Pick the next free employee code (older databases may already hold codes).
  const all = await db.employee.findMany({ select: { code: true } })
  const max = all.reduce((m, e) => {
    const n = parseInt(e.code.replace(/\D/g, ''), 10)
    return Number.isFinite(n) && n > m ? n : m
  }, 0)
  await db.employee.create({
    data: {
      code: `EMP-${String(max + 1).padStart(3, '0')}`,
      fullName: 'Rana Haddad',
      email,
      position: 'Communications Officer',
      department: 'Communications & Fundraising',
      hireDate: new Date('2025-11-03'),
      supervisorId: amina?.id ?? null,
    },
  })
}

// Every employee gets a login account with the demo default password,
// except the deliberately unactivated hire(s). Admin account too.
async function ensureAccounts(): Promise<void> {
  const admin = await db.user.findUnique({ where: { email: ADMIN_EMAIL } })
  if (!admin) {
    await db.user.create({
      data: {
        email: ADMIN_EMAIL,
        passwordHash: hashPassword('admin2024'),
        role: 'ADMIN',
      },
    })
  }
  const employees = await db.employee.findMany({ include: { user: true } })
  for (const e of employees) {
    if (e.user) continue
    if (UNACTIVATED_EMAILS.includes(e.email)) continue
    const clash = await db.user.findUnique({ where: { email: e.email } })
    if (clash) continue
    await db.user.create({
      data: {
        email: e.email,
        passwordHash: hashPassword(DEFAULT_EMPLOYEE_PASSWORD),
        role: e.isHR ? 'HR' : 'EMPLOYEE',
        employeeId: e.id,
      },
    })
  }
}

async function seedDemoData(): Promise<void> {

  const amina = await db.employee.create({
    data: {
      code: 'EMP-001',
      fullName: 'Amina Rahman',
      email: 'amina.rahman@inara-demo.org',
      position: 'Executive Director',
      department: 'Executive Management',
      hireDate: new Date('2018-02-01'),
    },
  })
  await db.employee.create({
    data: {
      code: 'EMP-002',
      fullName: 'Omar Faris',
      email: 'omar.faris@inara-demo.org',
      position: 'HR Director',
      department: 'Human Resources',
      hireDate: new Date('2019-05-15'),
      supervisorId: amina.id,
      isHR: true,
    },
  })
  const hala = await db.employee.create({
    data: {
      code: 'EMP-003',
      fullName: 'Hala Saab',
      email: 'hala.saab@inara-demo.org',
      position: 'Programs Manager',
      department: 'Programs',
      hireDate: new Date('2020-03-10'),
      supervisorId: amina.id,
    },
  })
  const maya = await db.employee.create({
    data: {
      code: 'EMP-004',
      fullName: 'Maya Tannous',
      email: 'maya.tannous@inara-demo.org',
      position: 'Senior Case Officer',
      department: 'Case Management',
      hireDate: new Date('2021-06-01'),
      supervisorId: hala.id,
    },
  })
  const youssef = await db.employee.create({
    data: {
      code: 'EMP-005',
      fullName: 'Youssef Amin',
      email: 'youssef.amin@inara-demo.org',
      position: 'Case Officer',
      department: 'Case Management',
      hireDate: new Date('2022-09-15'),
      supervisorId: hala.id,
    },
  })
  const nour = await db.employee.create({
    data: {
      code: 'EMP-006',
      fullName: 'Nour Farah',
      email: 'nour.farah@inara-demo.org',
      position: 'Junior Case Officer',
      department: 'Case Management',
      hireDate: new Date('2024-01-08'),
      supervisorId: maya.id,
    },
  })

  // --- Helpers to build the 27-item form ratings ---------------------------
  // `items('quality', [4,4,3])` -> { q1: 4, q2: 4, q3: 3 }
  const sectionKeys: Record<string, string[]> = {
    quality: ['q1', 'q2', 'q3'],
    communication: ['c1', 'c2', 'c3'],
    teamwork: ['t1', 't2', 't3'],
    leadership: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10', 'l11', 'l12'],
    initiative: ['i1', 'i2', 'i3'],
    innovation: ['n1', 'n2', 'n3'],
  }
  const items = (sectionKey: string, values: number[]): Ratings => {
    const keys = sectionKeys[sectionKey]
    const out: Ratings = {}
    keys.forEach((k, i) => {
      out[k] = values[i] ?? values[values.length - 1] ?? 3
    })
    return out
  }

  // ================= Appraisal cycles =========================================
  // H1 2026 is closed (Maya's finalized appraisal); the H2 2026 appraisal is
  // open now (end of the year). H1 2027 goal planning is opened by HR in January.
  const h1 = await createCycle(2026, 1, 'CLOSED')
  const h2 = await createCycle(2026, 2, 'APPRAISAL')
  await db.cycle.update({
    where: { id: h2.id },
    data: {
      planningDeadline: new Date('2026-07-31T23:59:59Z'),
      selfAssessmentDeadline: new Date('2026-12-15T23:59:59Z'),
      reviewDeadline: new Date('2026-12-28T23:59:59Z'),
    },
  })
  // Monthly salaries (HR only) for raise budgeting.
  const salaries: [string, number][] = [
    [amina.id, 4200], [hala.id, 2600], [maya.id, 1700], [youssef.id, 1300], [nour.id, 1050],
  ]
  for (const [id, salary] of salaries) await db.employee.update({ where: { id }, data: { salary } })
  const toPlan = (goals: Goal[]): string =>
    JSON.stringify(goals.map(({ id, description, measurement }): PlannedGoal => ({ id, description, measurement })))

  // ================= Completed past cycle for Maya ==========================
  // H1 2026 — shows the complete finalized appraisal in History and on the
  // HR Dashboard. Her goals were planned and approved in January.
  const mayaSelf: Ratings = {
    ...items('quality', [4, 4, 4]),
    ...items('communication', [4, 3, 4]),
    ...items('teamwork', [5, 4, 5]),
    ...items('leadership', [4, 4, 3, 5, 4, 4, 3, 4, 3, 3, 3, 4]),
    ...items('initiative', [4, 4, 4]),
    ...items('innovation', [3, 4, 3]),
  }
  const mayaSelfComments: SectionComments = {
    quality: 'Introduced a two-step verification pass for case files, which cut documentation rework this cycle.',
    communication: 'I keep case notes current and share weekly updates; I want to be more concise in written reports.',
    teamwork: 'I step in whenever the case team is stretched and coached Nour and Youssef on complex files.',
    leadership: 'Comfortable guiding junior colleagues day-to-day; I have less exposure to budget and board-level work.',
    initiative: 'Took over the intake audit without being asked and checked with Hala before changing the checklist.',
    innovation: 'Proposed a shared case tracker for the team; adoption is still partial but the intake queue is clearer.',
  }
  const mayaGoals: Goal[] = [
    {
      id: 'g1',
      description: 'Complete 95% of assigned beneficiary case files on schedule',
      measurement: 'Case-file completion rate in the case-management system, reviewed monthly',
      selfRating: 3,
      managerRating: 3,
    },
    {
      id: 'g2',
      description: 'Mentor two junior officers on case documentation standards',
      measurement: "Junior officers' documentation error rate and a monthly mentoring log",
      selfRating: 2,
      managerRating: 2,
    },
  ]

  const supervisorRatings: Ratings = {
    ...items('quality', [4, 5, 4]),
    ...items('communication', [4, 4, 4]),
    ...items('teamwork', [5, 4, 5]),
    ...items('leadership', [4, 4, 4, 5, 4, 4, 4, 4, 3, 3, 3, 4]),
    ...items('initiative', [5, 4, 4]),
    ...items('innovation', [3, 4, 3]),
  }
  const supervisorComments: SectionComments = {
    quality: 'Maya sets the quality bar for the case team; her files are audit-ready with almost no rework.',
    communication: 'Clear, timely updates in writing; occasionally detail-heavy in oral briefings.',
    teamwork: 'The first to help when a colleague is overloaded and trusted with the hardest cases.',
    leadership: 'Dependable guidance for the juniors; ready for more formal team leadership next period.',
    initiative: 'Took full ownership of the intake audit without being prompted.',
    innovation: 'Her shared case-tracker proposal is a good idea; rollout needs her continued push.',
  }
  const peerRatings: Ratings = {
    ...items('quality', [4, 4, 4]),
    ...items('communication', [3, 4, 4]),
    ...items('teamwork', [4, 4, 4]),
    ...items('leadership', [4, 4, 3, 4, 4, 4, 3, 3, 3, 2, 2, 4]),
    ...items('initiative', [4, 4, 4]),
    ...items('innovation', [3, 4, 3]),
  }
  const peerComments: SectionComments = {
    quality: 'Reliable colleague who raises the quality bar for the whole case team.',
    communication: 'Shares information freely; happy to walk me through tricky cases whenever I ask.',
    teamwork: 'Can always be counted on — she delivers what she promises.',
    leadership: 'Approachable and fair; natural point of reference for the juniors.',
    initiative: 'Sometimes takes on too much before asking for help.',
    innovation: 'Open to new ways of working and champions them in team meetings.',
  }
  const superviseeRatings: Ratings = {
    ...items('quality', [4, 4, 5]),
    ...items('communication', [4, 4, 4]),
    ...items('teamwork', [5, 4, 5]),
    ...items('leadership', [4, 5, 4, 5, 4, 4, 3, 3, 3, 3, 3, 4]),
    ...items('initiative', [4, 4, 4]),
    ...items('innovation', [3, 3, 3]),
  }
  const superviseeComments: SectionComments = {
    quality: 'Reviews my files patiently and explains exactly what a good case file looks like.',
    communication: 'Listens properly — I never feel dismissed, even with basic questions.',
    teamwork: 'Covers for the team when it matters and never takes credit for others’ work.',
    leadership: 'Gives clear priorities and honest feedback; a short weekly touchpoint would help juniors even more.',
    initiative: 'Finds problems in my files before they escalate.',
    innovation: 'Encourages me to suggest better ways of doing intake work.',
  }

  const past = await db.appraisal.create({
    data: {
      employeeId: maya.id,
      period: h1.label,
      cycleId: h1.id,
      status: 'COMPLETED',
      selfRatings: JSON.stringify(mayaSelf),
      selfComments: JSON.stringify(mayaSelfComments),
      goals: JSON.stringify(mayaGoals),
      employeeSummary:
        'I delivered a high on-time completion rate, mentored two junior officers and took ownership of the intake audit. Next period I want to grow toward structured team leadership.',
      signature: 'Maya Tannous',
      managerGoalRatings: JSON.stringify({ g1: 3, g2: 2 }),
      managerSummary:
        'Maya consistently delivers high-quality case work and is the go-to officer for complex beneficiary situations. Delegating more routine cases would free capacity for team leadership.',
      overallRating: 3,
      managerSignature: 'Hala Saab',
      submittedAt: new Date('2026-06-26T09:00:00Z'),
      completedAt: new Date('2026-07-14T14:00:00Z'),
      // Development + full close-out + raise decision
      careerGoals: 'Grow into a case-team lead role within two years.',
      developmentNeeds: 'Formal supervision skills and budget basics.',
      developmentPlan: JSON.stringify([
        { area: 'Team leadership', action: 'Lead the weekly case-review huddle', support: 'Monthly coaching with Hala', targetDate: '2026-12-31' },
        { area: 'Budgeting', action: 'Complete the NGO budgeting short course', support: 'Training budget approved', targetDate: '2026-10-31' },
      ]),
      discussionHeldAt: new Date('2026-07-16T10:00:00Z'),
      discussionNotes: 'Discussed the strong results and Maya’s interest in leading the case team. Agreed to build supervision experience in H2.',
      employeeResponse: 'AGREE',
      employeeFinalComment: 'Thank you — I agree and look forward to leading the huddles.',
      employeeAcknowledgedAt: new Date('2026-07-17T09:00:00Z'),
      nextLevelApproverName: 'Amina Rahman',
      nextLevelApprovedAt: new Date('2026-07-20T12:00:00Z'),
      raiseStatus: 'APPROVED',
      raiseDecidedBy: 'Omar Faris',
      raiseDecidedAt: new Date('2026-07-22T12:00:00Z'),
    },
  })
  await db.review.createMany({
    data: [
      {
        appraisalId: past.id,
        reviewerId: hala.id,
        relationship: 'SUPERVISOR',
        timeSpent: 'EVERY_DAY',
        ratings: JSON.stringify(supervisorRatings),
        comments: JSON.stringify(supervisorComments),
        status: 'COMPLETED',
        completedAt: new Date('2026-07-08T10:00:00Z'),
      },
      {
        appraisalId: past.id,
        reviewerId: youssef.id,
        relationship: 'PEER',
        timeSpent: 'EVERY_DAY',
        ratings: JSON.stringify(peerRatings),
        comments: JSON.stringify(peerComments),
        status: 'COMPLETED',
        completedAt: new Date('2026-07-09T09:30:00Z'),
      },
      {
        appraisalId: past.id,
        reviewerId: nour.id,
        relationship: 'SUPERVISEE',
        timeSpent: 'FEW_TIMES_A_WEEK',
        ratings: JSON.stringify(superviseeRatings),
        comments: JSON.stringify(superviseeComments),
        status: 'COMPLETED',
        completedAt: new Date('2026-07-10T11:15:00Z'),
      },
    ],
  })

  const result = computeFinalResult(mayaSelf, [
    { relationship: 'SUPERVISOR', reviewerName: 'Hala Saab', ratings: supervisorRatings },
    { relationship: 'PEER', reviewerName: 'Youssef Amin', ratings: peerRatings },
    { relationship: 'SUPERVISEE', reviewerName: 'Nour Farah', ratings: superviseeRatings },
  ])
  await db.appraisal.update({
    where: { id: past.id },
    data: { finalScore: result.finalScore, proposedRaise: result.proposedRaise, approvedRaise: result.proposedRaise },
  })

  // ================= Youssef's current-cycle submission ======================
  // Awaiting review — demonstrates the Manager tab (for Hala) and the
  // Subordinate tab (peer review for Maya), plus the "no direct report"
  // case (the upward review is not applicable for Youssef).
  const youssefSelf: Ratings = {
    ...items('quality', [4, 4, 3]),
    ...items('communication', [3, 3, 4]),
    ...items('teamwork', [4, 4, 4]),
    ...items('leadership', [3, 3, 3, 4, 3, 3, 2, 3, 2, 2, 2, 3]),
    ...items('initiative', [3, 3, 4]),
    ...items('innovation', [3, 3, 2]),
  }
  const youssefComments: SectionComments = {
    quality: 'I double-check my case files against the checklist before submitting them.',
    communication: 'I prefer short written updates; oral briefings to larger groups still push me.',
    teamwork: 'Happy to swap shifts and cover intake when the team needs it.',
    leadership: 'I support new colleagues informally; formal leadership is not my ambition yet.',
    initiative: 'I rebuilt the intake checklist on my own initiative after the Q1 error spike.',
    innovation: 'The checklist redesign was my idea; I want to keep improving it.',
  }
  const youssefGoals: Goal[] = [
    {
      id: 'g1',
      description: 'Close 40 case files with complete documentation',
      measurement: 'Number of files closed in the system with zero documentation remarks, checked monthly',
      selfRating: 3,
    },
    {
      id: 'g2',
      description: 'Rebuild the intake checklist to cut registration errors',
      measurement: 'Registration error rate per 100 new intakes, before vs after the new checklist',
      selfRating: 3,
    },
    {
      id: 'g3',
      description: 'Attend the presentation-skills workshop and deliver one all-hands update',
      measurement: 'Workshop attendance plus one delivered all-hands presentation',
      selfRating: 2,
    },
  ]

  const current = await db.appraisal.create({
    data: {
      employeeId: youssef.id,
      period: h2.label,
      cycleId: h2.id,
      status: 'SUBMITTED',
      selfRatings: JSON.stringify(youssefSelf),
      selfComments: JSON.stringify(youssefComments),
      goals: JSON.stringify(youssefGoals),
      employeeSummary:
        'I focused on speed and accuracy of case work this period; the new intake checklist cut registration errors by roughly a third.',
      signature: 'Youssef Amin',
      submittedAt: new Date('2026-11-24T08:45:00Z'),
    },
  })
  await db.review.createMany({
    data: [
      { appraisalId: current.id, reviewerId: hala.id, relationship: 'SUPERVISOR' },
      { appraisalId: current.id, reviewerId: maya.id, relationship: 'PEER' },
    ],
  })

  // ================= Goal plans ==============================================
  // H1 2026: Maya's January plan (assessed in her H1 appraisal above).
  // H2 2026: planned at the H1 appraisal. Maya, Youssef and Hala are approved;
  // Nour's plan awaits Maya's approval (demo of the supervisor approval step).
  const mayaH2Goals: Goal[] = [
    {
      id: 'g1',
      description: 'Lead a weekly case-review huddle for the junior case officers',
      measurement: 'Huddle held at least 20 times in H2, with a short action log after each one',
      selfRating: null,
    },
    {
      id: 'g2',
      description: 'Roll out the shared case tracker to the whole case-management team',
      measurement: 'All case officers using the tracker for new intakes by 30 September',
      selfRating: null,
    },
  ]
  const halaH2Goals: Goal[] = [
    {
      id: 'g1',
      description: 'Deliver the H2 program work plan on time and within budget',
      measurement: 'Quarterly milestones met and spending within 5% of the approved budget',
      selfRating: null,
    },
  ]
  const nourH2Goals: Goal[] = [
    {
      id: 'g1',
      description: 'Handle 25 case files independently with complete documentation',
      measurement: 'Files closed in the system with zero documentation remarks by 15 December',
      selfRating: null,
    },
  ]
  const approved = (when: string, by: string) => ({
    status: 'APPROVED',
    decidedByName: by,
    submittedAt: new Date(when),
    decidedAt: new Date(when),
  })
  await db.goalPlan.createMany({
    data: [
      { employeeId: maya.id, cycleId: h1.id, goals: toPlan(mayaGoals), ...approved('2026-01-14T10:00:00Z', 'Hala Saab') },
      { employeeId: maya.id, cycleId: h2.id, goals: toPlan(mayaH2Goals), ...approved('2026-07-02T10:00:00Z', 'Hala Saab') },
      { employeeId: youssef.id, cycleId: h2.id, goals: toPlan(youssefGoals), ...approved('2026-07-03T10:00:00Z', 'Hala Saab') },
      { employeeId: hala.id, cycleId: h2.id, goals: toPlan(halaH2Goals), ...approved('2026-07-06T10:00:00Z', 'Amina Rahman') },
      {
        employeeId: nour.id,
        cycleId: h2.id,
        goals: toPlan(nourH2Goals),
        status: 'SUBMITTED',
        submittedAt: new Date('2026-11-20T10:00:00Z'),
      },
    ],
  })

  // ================= CEO and anonymous feedback ===============================
  // Amina is the CEO (chosen by the admin in Settings). Hala gives Nour
  // anonymous feedback copying Nour's supervisor (Maya): Nour sees it without
  // a name, Maya sees it as copied. Youssef thanks Omar (HR, another team)
  // copying the CEO; Omar replied.
  await setCeo(amina.id)
  await db.feedback.create({
    data: {
      senderId: hala.id,
      recipientId: nour.id,
      createdAt: new Date('2026-11-18T09:00:00Z'),
      messages: {
        create: {
          author: 'SENDER',
          body: 'Your walkthrough of the new intake form at the all-staff meeting was clear and well prepared. Next time, leave a few minutes for questions at the end — people had more to ask.',
          copySupervisor: true,
          copiedSupervisorId: maya.id,
          createdAt: new Date('2026-11-18T09:00:00Z'),
        },
      },
    },
  })
  const omar = await db.employee.findUnique({ where: { email: 'omar.faris@inara-demo.org' } })
  if (omar) {
    await db.feedback.create({
      data: {
        senderId: youssef.id,
        recipientId: omar.id,
        createdAt: new Date('2026-11-10T08:00:00Z'),
        messages: {
          create: [
            {
              author: 'SENDER',
              body: 'Thank you for sorting out my contract renewal so quickly and explaining every step. It made a stressful week much easier.',
              copyCEO: true,
              copiedCeoId: amina.id,
              createdAt: new Date('2026-11-10T08:00:00Z'),
            },
            {
              author: 'RECIPIENT',
              body: 'Thank you — that is really kind to hear. Please reach out any time you have questions about HR processes.',
              createdAt: new Date('2026-11-11T10:30:00Z'),
            },
          ],
        },
      },
    })
  }

  // ================= Mid-period check-in and audit history ====================
  const mayaH2Plan = await db.goalPlan.findUnique({ where: { employeeId_cycleId: { employeeId: maya.id, cycleId: h2.id } } })
  if (mayaH2Plan) {
    await db.goalCheckIn.create({
      data: {
        goalPlanId: mayaH2Plan.id,
        authorRole: 'EMPLOYEE',
        authorName: 'Maya Tannous',
        progress: JSON.stringify({ g1: 'ON_TRACK', g2: 'AT_RISK' }),
        comment: 'Huddles are running weekly. Tracker rollout is slower — two officers still use paper intake.',
        createdAt: new Date('2026-09-30T09:00:00Z'),
      },
    })
  }
  await db.auditLog.createMany({
    data: [
      { actorName: 'Omar Faris', actorRole: 'HR', action: 'CYCLE_CLOSED', target: h1.label, createdAt: new Date('2026-07-25T09:00:00Z') },
      { actorName: 'Omar Faris', actorRole: 'HR', action: 'RAISE_DECIDED', target: 'Maya Tannous', details: `H1 2026 · approved ${result.proposedRaise}%`, createdAt: new Date('2026-07-22T12:00:00Z') },
      { actorName: 'Omar Faris', actorRole: 'HR', action: 'CYCLE_APPRAISAL_OPENED', target: h2.label, createdAt: new Date('2026-11-16T08:00:00Z') },
    ],
  })
}
