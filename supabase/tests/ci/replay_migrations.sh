#!/usr/bin/env bash
# Replays every migration in version order on an empty PostgreSQL 17 database,
# records each in supabase_migrations.schema_migrations, then runs the
# security invariants. Usage: PGHOST=... PGUSER=... PGDATABASE=... replay_migrations.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
psql -v ON_ERROR_STOP=1 -q -c "alter database \"${PGDATABASE}\" set search_path = public, extensions"
psql -v ON_ERROR_STOP=1 -q -f tests/ci/supabase_platform_stubs.sql
count=0
for f in $(ls migrations/*.sql | sort); do
  base=$(basename "$f" .sql); version=${base%%_*}; name=${base#*_}
  psql -v ON_ERROR_STOP=1 -q -1 -f "$f" > /dev/null
  psql -v ON_ERROR_STOP=1 -q -c "insert into supabase_migrations.schema_migrations(version,name) values ('$version','$name')"
  count=$((count+1))
done
echo "Applied $count migrations."
psql -v ON_ERROR_STOP=1 -f tests/security_invariants.sql
for t in tests/behaviour/*.sql; do
  [ -e "$t" ] || continue
  echo "Running $t"; psql -v ON_ERROR_STOP=1 -q -f "$t"
done
echo "Database checks passed."
