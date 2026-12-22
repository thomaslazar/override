#!/bin/sh
# Tunes in N parallel shards, then merges. Usage: tools/tune-all.sh [--fields] [--names a,b] [N=4]
cd "$(dirname "$0")/.." || exit 1
F=; N=4; NAMES=; next=
for a in "$@"; do
  if [ "$next" ]; then NAMES="--names $a"; next=; continue; fi
  case $a in --fields) F=--fields ;; --names) next=1 ;; *) N=$a ;; esac
done
pids=; i=0
while [ "$i" -lt "$N" ]; do
  node tools/tune-boards.mjs $F $NAMES --resume --shard "$i/$N" > "tools/.tune-shard-$i.log" 2>&1 &
  pids="$pids $!"
  i=$((i + 1))
done
fail=0
for p in $pids; do wait "$p" || fail=1; done
[ "$fail" = 0 ] || { echo "a shard failed, see tools/.tune-shard-*.log; shard files kept, rerun to resume" >&2; exit 1; }
# shards share the cores (4 cores, 8 threads here), so their prepare times run 2 to 6 times long: a board dropped only
# for its prepare time leaves its shard file and is tuned again alone
SLOW=$(node -e '
const fs = require("fs"), out = [], f0 = "tools/.tune-state.json", done = fs.existsSync(f0) ? JSON.parse(fs.readFileSync(f0, "utf8")) : {};
for (let i = 0; i < +process.argv[1]; i++) {
  const f = `tools/.tune-state-${i}.json`; if (!fs.existsSync(f)) continue;
  const s = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const k of Object.keys(s)) if (!(k in done) && /^prepare/.test(s[k].drop ?? "")) { out.push(k); delete s[k] }   // a shard file also holds the merged state
  fs.writeFileSync(f, JSON.stringify(s));
}
process.stdout.write(out.join(","));' "$N")
[ -z "$SLOW" ] || node tools/tune-boards.mjs $F --names "$SLOW" --resume > tools/.tune-slow.log 2>&1 || { echo "the serial pass failed, see tools/.tune-slow.log" >&2; exit 1; }
# shard files survive an interrupted run, so a rerun resumes; a finished merge clears them
node tools/tune-boards.mjs $F --merge "$N" && rm -f tools/.tune-state-[0-9]*.json
