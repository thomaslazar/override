#!/bin/sh
# Tunes in N parallel shards, then merges. Usage: tools/tune-all.sh [--fields] [N=8]
cd "$(dirname "$0")/.." || exit 1
F=; N=8
for a in "$@"; do case $a in --fields) F=--fields ;; *) N=$a ;; esac; done
i=0
while [ "$i" -lt "$N" ]; do
  node tools/tune-boards.mjs $F --resume --shard "$i/$N" > "tools/.tune-shard-$i.log" 2>&1 &
  i=$((i + 1))
done
wait
# shard files survive an interrupted run, so a rerun resumes; a finished merge clears them
node tools/tune-boards.mjs $F --merge "$N" && rm -f tools/.tune-state-[0-9]*.json
