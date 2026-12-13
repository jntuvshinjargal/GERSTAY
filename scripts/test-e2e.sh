#!/usr/bin/env bash
# Runs every browser suite against a server started with `npm run start:test`
# (after `npm run build`), reseeding between suites that change data and
# pausing between suites that sign in (the login limit is 5 a minute).
#   npm run test:e2e:all                 # all suites
#   SUITES="smoke a11y" npm run test:e2e:all
# Exits non-zero if any suite fails. Set PAUSE=0 to skip the pauses when the
# server runs without the login limit.
set -u
BASE_URL=${BASE_URL:-http://localhost:3000}
PAUSE=${PAUSE:-65}
SUITES=${SUITES:-"hardening e2e-reviews booking listings discovery explore smoke a11y holds reviews-db"}
failed=()

until curl -fsS -o /dev/null "$BASE_URL/api/health"; do
  echo "waiting for $BASE_URL ..."; sleep 2
done

seed() { npm run --silent db:seed > /dev/null || { echo "seed failed"; exit 1; }; }
pause() { [ "$PAUSE" -gt 0 ] && { echo "… waiting ${PAUSE}s for the login limit"; sleep "$PAUSE"; }; }
run() {
  local name=$1; shift
  echo "━━ $name"
  if "$@"; then echo "━━ $name: ok"; else echo "━━ $name: FAILED"; failed+=("$name"); fi
}

for suite in $SUITES; do
  case $suite in
    hardening)    seed; run hardening node tests/e2e/hardening.cjs; pause ;;
    e2e-reviews)  seed; run e2e-reviews node tests/e2e/reviews.cjs; pause ;;
    booking)      seed; run booking node tests/e2e/booking.cjs; pause ;;
    listings)     seed; run listings node tests/e2e/listing-flow.cjs; pause ;;
    discovery)    seed; run discovery node tests/e2e/discovery.cjs ;;
    explore)      run explore node tests/e2e/explore.cjs; pause ;;
    smoke)        run smoke node tests/e2e/auth-smoke.cjs; pause ;;
    a11y)         seed; run a11y node tests/e2e/a11y.cjs; pause ;;
    holds)        seed; run holds npx tsx --conditions=react-server tests/holds.ts ;;
    reviews-db)   seed; run reviews-db npx tsx --conditions=react-server tests/reviews.ts ;;
    *) echo "unknown suite: $suite"; failed+=("$suite") ;;
  esac
done
seed

if [ ${#failed[@]} -gt 0 ]; then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "all suites passed"
