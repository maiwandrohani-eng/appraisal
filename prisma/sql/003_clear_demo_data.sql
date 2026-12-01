-- Remove ALL data (demo organization, test staff, appraisals, feedback, logs)
-- so the app starts empty for real use. The tables and security settings stay.
--
-- Run this ONLY AFTER setting SEED_DEMO_DATA=false (plus ADMIN_EMAIL and
-- ADMIN_PASSWORD) in Vercel and redeploying — otherwise the app refills the
-- empty database with demo data on the next visit.
--
-- This cannot be undone. Download a backup first if you want to keep anything
-- (Settings → Backups → Download backup now).

TRUNCATE TABLE
  "PasswordReset",
  "AuditLog",
  "EmailOutbox",
  "Notification",
  "FeedbackView",
  "FeedbackMessage",
  "Feedback",
  "Review",
  "GoalCheckIn",
  "Appraisal",
  "GoalPlan",
  "Cycle",
  "Setting",
  "User",
  "Employee"
RESTART IDENTITY CASCADE;

-- Check: every count below should be 0
SELECT 'Employee' AS table_name, count(*) FROM "Employee"
UNION ALL SELECT 'User', count(*) FROM "User"
UNION ALL SELECT 'Appraisal', count(*) FROM "Appraisal"
UNION ALL SELECT 'Feedback', count(*) FROM "Feedback";
