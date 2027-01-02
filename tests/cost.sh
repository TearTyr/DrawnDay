#!/bin/bash
# What the released app and the one without a page cost on the same phone with the same diary:
# start, memory, and the work of 20 still seconds. The numbers of an emulated phone say something
# about each other only, and nothing about a real phone.
# cost.sh RELEASED.apk, after tests/native.sh has put the diary into app.drawnday.next.
set -euo pipefail
adb install -r "$1" > /dev/null
new=/data/data/app.drawnday.next/files old=/data/data/app.drawnday/files
adb shell am start -W -n app.drawnday/kravo.Screen > /dev/null; sleep 8; adb shell am force-stop app.drawnday
owner=$(adb shell stat -c %u:%g $old | tr -d '\r')
adb shell "rm -rf $old/saved; cp -r $new/saved $new/diary.json $old/; chown -R $owner $old; restorecon -R $old"

# The processes of an app with its Kravo program; a page has one more that draws it.
running() {
  local user=$(adb shell stat -c %U "/data/data/$1" | tr -d '\r')
  adb shell ps -A -o PID,USER,NAME | tr -d '\r' | awk -v u="$user" -v a="$1" '$2 == u || (a == "app.drawnday" && $3 ~ /webview.*sandboxed/) {print $1}'
}
memory_of() { local sum=0 p; for p in $(running "$1"); do sum=$((sum + $(adb shell cat /proc/"$p"/smaps_rollup | awk '/^Pss:/ {print $2}'))); done; echo $((sum / 1024)); }
worked() { local sum=0 p; for p in $(running "$1"); do sum=$((sum + $(adb shell cat /proc/"$p"/stat | sed 's/.*) //' | awk '{print $12 + $13}'))); done; echo $sum; }
# Each thread: its number, its work and that of the system for it, its name.
threads() {
  for p in $(running "$1"); do adb shell "cat /proc/$p/task/*/stat" | tr -d '\r' | sed 's/^\([0-9]*\) (\(.*\)) /\1 \2|/' | awk -F'|' '{split($1, n, " "); name = $1; sub(/^[0-9]* /, "", name); gsub(/ /, "_", name); split($2, v, " "); print n[1], v[12], v[13], name}'; done
}
# How many thousandths of a second until the newest drawing of the diary, green or blue, is on the screen.
until_seen() {
  local begun=$(date +%s%3N)
  adb shell am start -n "$1/kravo.Screen" > /dev/null
  for _ in $(seq 30); do
    adb exec-out screencap > screen/now.raw
    if python3 - <<'PY'
import struct, sys
data = open("screen/now.raw", "rb").read()
wide, high = struct.unpack("<2I", data[:8])
near = lambda dot, color: all(abs(a - b) < 9 for a, b in zip(dot, color))
dots = [data[16 + 4 * i:19 + 4 * i] for i in range(0, wide * high, 997)]
sys.exit(max(sum(near(d, c) for d in dots) for c in ((20, 180, 90), (30, 90, 220))) < len(dots) * 0.1)
PY
    then echo $(($(date +%s%3N) - begun)); return 0; fi
  done
  echo never
  echo "The drawing of $1 was never on the screen" >&2
}
# Eight times from one page to another, one and a half seconds apart: the work for each, in
# milliseconds, and for the log how long the pictures stood that reached the screen.
switches() {
  local before after at
  adb shell input tap 665 2210; sleep 4; adb shell input tap 155 2210; sleep 6
  before=$(worked "$1")
  adb shell 'for i in 1 2 3 4; do input tap 665 2210; sleep 1.5; input tap 155 2210; sleep 1.5; done'
  after=$(worked "$1")
  adb exec-out screencap -p > "screen/switched-$1.png"
  # Android keeps when the last 127 pictures of each layer reached the glass.
  adb shell dumpsys SurfaceFlinger --list | tr -d '\r' | grep -F "$1/" | sed 's/^RequestedLayerState{//; s/ parentId.*//; s/}$//' | sort -u | while read -r at; do
    adb shell "dumpsys SurfaceFlinger --latency '$at'" < /dev/null | tr -d '\r' | awk -v n="$at" 'NR > 1 && $2 > 0 && $2 < 9e18 {t[++c] = $2 / 1e6} END {if (c > 9) {s = "pictures of " n ": " c ", ms between them:"; for (i = 2; i <= c; i++) s = s " " int(t[i] - t[i-1]); print s}}' >&2
  done || true
  echo $(((after - before) * 10 / 8))
}
echo "| | until the drawing is seen, ms (five times) | memory, MB | work in 20 still seconds, ms | and in 10 later, ms | work for one switch of the page, ms | size of the APK, KB |"
echo "|---|---|---|---|---|---|---|"
for app in app.drawnday app.drawnday.next; do
  starts=
  for _ in 1 2 3 4 5; do
    adb shell am force-stop $app; sleep 1
    starts="$starts $(until_seen $app)"
  done
  sleep 12
  memory=$(memory_of $app)
  # What was counted, to see that nothing is missing.
  for p in $(running $app); do adb shell "echo counted $app: \$(ps -o NAME= -p $p) \$(grep ^Pss: /proc/$p/smaps_rollup)" | tr -d '\r' >&2; done
  threads $app > screen/threads-0.txt; before=$(worked $app); sleep 20; after=$(worked $app); threads $app > screen/threads-1.txt
  # Which threads did it, in hundredths of a second, for the log only.
  join -j 1 <(sort screen/threads-0.txt) <(sort screen/threads-1.txt) | awk -v a=$app '$5 + $6 > $2 + $3 {print "worked", a, $4, "itself", $5 - $2, "for it", $6 - $3}' >&2
  # The ground of the one without a page comes to rest when nobody touches it for a while.
  sleep 6; rest=$(worked $app); sleep 10; rested=$(worked $app)
  adb exec-out screencap -p > "screen/cost-$app.png"
  switched=$(switches $app)
  file=next.apk; [ $app = app.drawnday ] && file=$1
  echo "| $app |$starts | $memory | $(((after - before) * 10)) | $(((rested - rest) * 10)) | $switched | $(($(stat -c %s "$file") / 1024)) |"
  adb shell am force-stop $app
done
rm -f screen/now.raw screen/threads-*.txt
