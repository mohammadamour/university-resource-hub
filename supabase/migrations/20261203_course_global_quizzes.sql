-- Migration: 20261203_course_global_quizzes.sql
--
-- Enables course-global quizzes that aggregate questions across all active
-- resources in a course (`scope = 'course'`, `resource_id = NULL`), while
-- keeping per-resource quiz attempts (`scope = 'resource'`) backwards-compatible.
--
-- HOW TO APPLY:
--   Run this script in Supabase Dashboard → SQL Editor.

ALTER TABLE quiz_attempts
  ALTER COLUMN resource_id DROP NOT NULL;

ALTER TABLE quiz_attempts
  ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'resource';

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_course_scope
  ON quiz_attempts (course_id, scope, completed_at DESC);
