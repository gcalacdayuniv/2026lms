#!/bin/sh
# One command that checks the project before you upload:
#   sh tools/tests/run-tests.sh          syntax + Worker lint + Worker tests + tailwind.css up to date
#   sh tools/tests/run-tests.sh --omr    also reads simulated phone photos of the answer sheet (needs playwright)
#   sh tools/tests/run-tests.sh --phone  also opens the app in a phone-sized browser (needs: npm i playwright, then npx playwright install chromium)
#   add --verbose to print everything (default: one line per step; the full log is kept in /tmp/run-tests.log)
# Needs Node 22 or newer. Stops at the first failure.
set -e
cd "$(dirname "$0")/../.."
VERBOSE=0
for a in "$@"; do [ "$a" = "--verbose" ] && VERBOSE=1; done
LOG=/tmp/run-tests.log; : > "$LOG"
# step "label" command...: quiet by default (keeps long test output out of the chat); on failure shows the FAIL lines and the tail.
step() {
  label="$1"; shift
  if [ "$VERBOSE" = 1 ]; then echo "== $label"; "$@"; return; fi
  if "$@" >> "$LOG" 2>&1; then
    echo "ok  $label"
  else
    echo "FAILED  $label  (full log: $LOG)"; grep '^FAIL' "$LOG" | head -20; tail -25 "$LOG"; exit 1
  fi
}
syntax() { for f in js/*.js worker/*.js sw.js tailwind.config.js; do node --check "$f" 2>/dev/null || node --input-type=module --check < "$f" || { echo "syntax error in $f"; return 1; }; done; }
step "1/4 JavaScript syntax" syntax
step "2/4 Worker + front-end lint (undefined names)" npx --yes eslint@9 -c tools/tests/eslint.config.mjs worker js
step "version check (sw.js = js/version.js)" node tools/tests/version-match.mjs
step "escaping check (user text in HTML)" node tools/tests/escape-check.mjs
step "3/4 Worker tests" node tools/tests/worker.test.mjs
step "    participation" node tools/tests/participation.test.mjs
step "    class grade" node tools/tests/class-grade-calc.test.mjs
step "    plan file" node tools/tests/plan-file.test.mjs
step "    accomplishment model" node tools/tests/accomplishment-model.test.mjs
step "    face check maths" node tools/tests/face-liveness.test.mjs
step "    face check library files (own copies in vendor/)" sh -c "test -s vendor/face-api/face-api.js && test -s vendor/face-api/model/tiny_face_detector_model.bin && test -s vendor/face-api/model/face_landmark_68_tiny_model.bin"
step "    report libraries (own copies in vendor/)" sh -c "test -s vendor/jspdf/jspdf.umd.min.js && test -s vendor/docx/docx.umd.js"
step "    exam sets" node tools/tests/exam-sets-count.test.mjs
step "4/4 tailwind.css up to date" sh tools/build-css.sh --check
for a in "$@"; do
  if [ "$a" = "--omr" ]; then step "scanner check" node tools/tests/omr-check.cjs; fi
done
if [ "$1" = "--phone" ]; then step "phone check" node tools/tests/phone-check.cjs; fi
[ "$VERBOSE" = 1 ] || echo "$(grep -c '^PASS' "$LOG") checks passed"
echo "ALL CHECKS PASSED"
