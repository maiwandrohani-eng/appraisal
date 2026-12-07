import { NextResponse } from 'next/server'
import { plainLength } from '@/lib/rich-text'
import { db } from '@/lib/db'
import { getDepartments } from '@/lib/departments'
import { DEV_CATEGORIES, audienceEmployeeIds, cleanResources, parseResources } from '@/lib/development'
import { audit } from '@/lib/audit'
import { notify } from '@/lib/notify'
import { isResponse, requireHRorAdmin } from '@/lib/auth'
import type { Session } from '@/lib/auth'

// Development programs, managed by HR and administrators.
const CATEGORY_LABEL: Record<string, string> = {
  CAPACITY: 'capacity development',
  SKILL: 'skills building',
  CAREER: 'career building',
  TRAINING: 'training',
  FEEDBACK: 'feedback',
}

function actorName(session: Session) {
  return session.employee?.fullName ?? 'System Administrator'
}

type Parsed = {
  title: string
  category: string
  description: string
  resources: ReturnType<typeof cleanResources>
  audience: string
  department: string | null
  employeeIds: string[]
  dueDate: Date | null
  required: boolean
}

async function parseBody(body: Record<string, unknown>): Promise<{ ok: true; data: Parsed } | { ok: false; error: string }> {
  const title = String(body.title ?? '').trim()
  const description = String(body.description ?? '').trim()
  const category = String(body.category ?? '')
  const audience = String(body.audience ?? '')
  if (title.length < 3) return { ok: false, error: 'Please give it a title.' }
  if (plainLength(description) < 10) return { ok: false, error: 'Please write the instructions (at least 10 characters).' }
  if (!(DEV_CATEGORIES as readonly string[]).includes(category)) return { ok: false, error: 'Please choose a type.' }
  if (!['ALL', 'DEPARTMENT', 'EMPLOYEES'].includes(audience)) return { ok: false, error: 'Please choose who it is for.' }
  const department = audience === 'DEPARTMENT' ? String(body.department ?? '') : null
  if (audience === 'DEPARTMENT' && !(await getDepartments()).includes(department ?? ''))
    return { ok: false, error: 'Please choose the department.' }
  const employeeIds = audience === 'EMPLOYEES' ? [...new Set((Array.isArray(body.employeeIds) ? body.employeeIds : []).map(String))] : []
  if (audience === 'EMPLOYEES' && employeeIds.length === 0) return { ok: false, error: 'Please choose at least one employee.' }
  let dueDate: Date | null = null
  if (body.dueDate) {
    dueDate = new Date(`${String(body.dueDate)}T23:59:59Z`)
    if (Number.isNaN(dueDate.getTime())) return { ok: false, error: 'Invalid due date.' }
  }
  return {
    ok: true,
    data: {
      title: title.slice(0, 200),
      category,
      description: description.slice(0, 20000),
      resources: cleanResources(body.resources),
      audience,
      department,
      employeeIds,
      dueDate,
      required: body.required === true,
    },
  }
}

async function announce(employeeIds: string[], item: { title: string; category: string; dueDate: Date | null; required: boolean }) {
  if (!employeeIds.length) return
  const kind = CATEGORY_LABEL[item.category] ?? 'development'
  await notify(employeeIds, {
    kind: 'HR',
    title: item.category === 'FEEDBACK' ? `New feedback from HR: ${item.title}` : `New ${kind}: ${item.title}`,
    body: `${item.required ? 'Required. ' : ''}${item.dueDate ? `Due ${item.dueDate.toISOString().slice(0, 10)}. ` : ''}Open My development to see the instructions.`,
    tab: 'development',
  })
}

// GET — every item with its progress.
export async function GET(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const items = await db.developmentItem.findMany({
    include: { assignments: { include: { employee: { select: { id: true, fullName: true, position: true, department: true, active: true } } } } },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  })
  const now = new Date()
  return NextResponse.json({
    items: items.map((i) => {
      const live = i.assignments.filter((a) => a.employee.active)
      return {
        id: i.id,
        title: i.title,
        category: i.category,
        description: i.description,
        resources: parseResources(i.resources),
        audience: i.audience,
        department: i.department,
        dueDate: i.dueDate,
        required: i.required,
        status: i.status,
        createdByName: i.createdByName,
        createdAt: i.createdAt,
        stats: {
          total: live.length,
          completed: live.filter((a) => a.status === 'COMPLETED').length,
          inProgress: live.filter((a) => a.status === 'IN_PROGRESS').length,
          overdue: i.dueDate && i.dueDate < now ? live.filter((a) => a.status !== 'COMPLETED').length : 0,
        },
        assignees: live
          .map((a) => ({
            assignmentId: a.id,
            employee: a.employee,
            status: a.status,
            employeeNote: a.employeeNote,
            evidenceUrl: a.evidenceUrl,
            completedAt: a.completedAt,
          }))
          .sort((x, y) => x.employee.fullName.localeCompare(y.employee.fullName)),
      }
    }),
  })
}

// POST — publish a new item to everyone, a department or chosen employees.
export async function POST(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const parsed = await parseBody(await request.json().catch(() => ({})))
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const d = parsed.data
  const ids =
    d.audience === 'EMPLOYEES'
      ? (await db.employee.findMany({ where: { id: { in: d.employeeIds }, active: true }, select: { id: true } })).map((e) => e.id)
      : await audienceEmployeeIds(d)
  if (d.audience === 'EMPLOYEES' && ids.length === 0) return NextResponse.json({ error: 'Those employees were not found.' }, { status: 400 })

  const item = await db.developmentItem.create({
    data: {
      title: d.title,
      category: d.category,
      description: d.description,
      resources: JSON.stringify(d.resources),
      audience: d.audience,
      department: d.department,
      dueDate: d.dueDate,
      required: d.required,
      createdByName: actorName(session),
      assignments: { createMany: { data: ids.map((employeeId) => ({ employeeId })) } },
    },
  })
  await audit(
    session,
    'DEVELOPMENT_PUBLISHED',
    d.title,
    `${CATEGORY_LABEL[d.category]} · ${d.audience === 'ALL' ? 'everyone' : d.audience === 'DEPARTMENT' ? d.department : `${ids.length} employee(s)`}`
  )
  await announce(ids, item)
  return NextResponse.json({ ok: true, id: item.id, assigned: ids.length })
}

// PATCH { id, ...fields } — edit; or { id, status: 'ARCHIVED' | 'ACTIVE' }.
// New people in the audience get it; people taken out keep it only if they
// already started.
export async function PATCH(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const body = await request.json().catch(() => ({}))
  const item = await db.developmentItem.findUnique({ where: { id: String(body.id ?? '') }, include: { assignments: true } })
  if (!item) return NextResponse.json({ error: 'Not found.' }, { status: 404 })

  if (body.status === 'ARCHIVED' || body.status === 'ACTIVE') {
    await db.developmentItem.update({ where: { id: item.id }, data: { status: body.status } })
    await audit(session, body.status === 'ARCHIVED' ? 'DEVELOPMENT_ARCHIVED' : 'DEVELOPMENT_RESTORED', item.title)
    return NextResponse.json({ ok: true })
  }

  const parsed = await parseBody(body)
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const d = parsed.data
  const ids =
    d.audience === 'EMPLOYEES'
      ? (await db.employee.findMany({ where: { id: { in: d.employeeIds }, active: true }, select: { id: true } })).map((e) => e.id)
      : await audienceEmployeeIds(d)
  const existing = new Set(item.assignments.map((a) => a.employeeId))
  const added = ids.filter((id) => !existing.has(id))
  const removable = item.assignments.filter((a) => !ids.includes(a.employeeId) && a.status === 'NOT_STARTED').map((a) => a.id)

  await db.$transaction([
    db.developmentItem.update({
      where: { id: item.id },
      data: {
        title: d.title,
        category: d.category,
        description: d.description,
        resources: JSON.stringify(d.resources),
        audience: d.audience,
        department: d.department,
        dueDate: d.dueDate,
        required: d.required,
      },
    }),
    db.developmentAssignment.createMany({ data: added.map((employeeId) => ({ itemId: item.id, employeeId })), skipDuplicates: true }),
    db.developmentAssignment.deleteMany({ where: { id: { in: removable } } }),
  ])
  await audit(session, 'DEVELOPMENT_UPDATED', d.title, `${added.length} added · ${removable.length} removed`)
  await announce(added, { ...d })
  return NextResponse.json({ ok: true, added: added.length, removed: removable.length })
}

// DELETE ?id= — remove an item and everyone's progress on it.
export async function DELETE(request: Request) {
  const session = await requireHRorAdmin(request)
  if (isResponse(session)) return session
  const id = new URL(request.url).searchParams.get('id') ?? ''
  const item = await db.developmentItem.findUnique({ where: { id } })
  if (!item) return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  await db.developmentItem.delete({ where: { id } })
  await audit(session, 'DEVELOPMENT_DELETED', item.title)
  return NextResponse.json({ ok: true })
}
