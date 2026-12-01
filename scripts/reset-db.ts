import { PrismaClient } from '@prisma/client'

// Wipes all rows so the idempotent ensureSeeded() re-creates the pristine demo
// organization on the next API request.
const db = new PrismaClient()

async function main() {
  await db.review.deleteMany()
  await db.appraisal.deleteMany()
  await db.user.deleteMany()
  await db.employee.deleteMany()
  const count = await db.employee.count()
  console.log(`Remaining employees: ${count} (expected 0)`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
