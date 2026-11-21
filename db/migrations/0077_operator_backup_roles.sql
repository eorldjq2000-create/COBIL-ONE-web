-- PGR170-CADM1: 관리자 앱 로그인 역할(cobil_operator)과 백업 읽기 역할(cobil_backup).
-- 비밀번호는 이 파일에 두지 않는다. 적용한 뒤 운영자가 각 역할에 SCRAM 검증값으로 따로 넣는다.
-- 비밀번호가 들어가기 전에는 두 역할 모두 로그인할 수 없다.
-- 운영 postgres 는 슈퍼유저가 아니므로 ALTER ROLE 에 슈퍼유저·복제 속성 낱말을 쓰지 않는다.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cobil_operator') THEN
    CREATE ROLE cobil_operator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cobil_backup') THEN
    CREATE ROLE cobil_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS INHERIT;
  END IF;
END $$;

-- 이미 있던 역할이어도 속성을 다시 맞춘다.
ALTER ROLE cobil_operator LOGIN NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT;
ALTER ROLE cobil_backup LOGIN NOCREATEDB NOCREATEROLE BYPASSRLS INHERIT;

-- 관리자 앱: 운영자 보안 정의 함수 실행 권한만 cobil_admin 에서 물려받는다. SET ROLE 은 막는다.
GRANT cobil_admin TO cobil_operator WITH INHERIT TRUE, SET FALSE;

-- 백업(pg_dump): 모든 표·시퀀스 읽기만 물려받는다. 쓰기 권한은 주지 않는다.
GRANT pg_read_all_data TO cobil_backup WITH INHERIT TRUE, SET FALSE;
