#!/usr/bin/env bash
set -euo pipefail
# Disposable CI fixture only.
[[ "${PGDATABASE:-}" == jottings_ci ]] || exit 2
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
psql -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO auth.users(id,email) VALUES ('99999999-9999-4999-8999-999999999999','race@example.test');
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
UPDATE public.profiles SET plan_tier='pro' WHERE id='99999999-9999-4999-8999-999999999999';
INSERT INTO public.jottings(id,user_id,auth_user_id,revision) VALUES ('race-doc','99999999-9999-4999-8999-999999999999','99999999-9999-4999-8999-999999999999',1);
SQL
for i in {1..12}; do
  psql -XqAt -v ON_ERROR_STOP=1 -v n="$i" >"$dir/$i" <<'SQL' &
SET ROLE authenticated;
SET request.jwt.claims = '{"role":"authenticated","sub":"99999999-9999-4999-8999-999999999999"}';
SELECT public.upsert_jotting_cas(jsonb_build_object('id','race-doc','title',:'n'::text),1)->>'status';
SQL
done
wait
test "$(cat "$dir"/* | grep -cx ok)" = 1
test "$(cat "$dir"/* | grep -cx conflict)" = 11
test "$(psql -XqAt -c "SELECT revision FROM public.jottings WHERE id='race-doc'")" = 2
