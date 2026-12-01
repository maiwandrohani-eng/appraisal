-- Lock down Supabase's auto-generated web API (PostgREST) for every app table.
-- The app connects as the table owner through Prisma, which bypasses RLS, so it
-- keeps working; with no policies, the anon/authenticated API roles get nothing.
ALTER TABLE "Employee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Appraisal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Cycle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoalPlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Review" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FeedbackMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Setting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoalCheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FeedbackView" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailOutbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PasswordReset" ENABLE ROW LEVEL SECURITY;

-- Check: every row below should show rls_enabled = true
SELECT relname AS table_name, relrowsecurity AS rls_enabled FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY relname;
