import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function main() {
  const employees = await db.employee.findMany({ orderBy: { code: 'asc' } })
  console.log('=== EMPLOYEES ===')
  for (const e of employees) {
    console.log(`${e.code} | ${e.fullName} | ${e.email} | sup=${e.supervisorId} | isHR=${e.isHR}`)
  }

  const appraisals = await db.appraisal.findMany({ orderBy: { period: 'asc' } })
  console.log('\n=== APPRAISALS ===')
  for (const a of appraisals) {
    const emp = await db.employee.findUnique({ where: { id: a.employeeId } })
    console.log(`${a.period} | ${emp?.fullName} | status=${a.status} | final=${a.finalScore} | raise=${a.proposedRaise}`)
  }

  console.log('\n=== REVIEWS ===')
  const reviews = await db.review.findMany()
  for (const r of reviews) {
    const appraisal = await db.appraisal.findUnique({ where: { id: r.appraisalId } })
    const subject = appraisal ? await db.employee.findUnique({ where: { id: appraisal.employeeId } }) : null
    const reviewer = await db.employee.findUnique({ where: { id: r.reviewerId } })
    console.log(`${appraisal?.period} | subject=${subject?.fullName} | reviewer=${reviewer?.fullName} | rel=${r.relationship} | status=${r.status}`)
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
