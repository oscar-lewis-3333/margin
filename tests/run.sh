#!/bin/sh
# Everything that can be checked without a browser. From the project folder:  sh tests/run.sh
# Needs Node.js 18 or later and nothing else. A test written as { todo: ... } is a known
# bug (see BUG_FIXES.MD): it is shown as "# TODO" and does not fail the run; when the bug
# is fixed it turns green, and the todo mark should then be taken off.
cd "$(dirname "$0")/.." || exit 1
status=0
node --no-warnings --experimental-loader ./tests/loader.mjs --test tests/*.test.mjs || status=1
node tests/check_voice.mjs || status=1
node tools/stamp.mjs --check || status=1
exit $status
