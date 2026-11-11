ALTER TABLE app.employee
  ADD COLUMN IF NOT EXISTS rank text CHECK (rank IN ('사원','주임','대리','과장','차장','팀장','부장','지점장','이사')),
  ADD COLUMN IF NOT EXISTS work_type text CHECK (work_type IN ('근무자','퇴직자','프리랜서','알바'));
