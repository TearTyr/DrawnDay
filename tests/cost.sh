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

# The processes of an app; a page has one more that draws it.
running() { adb shell ps -A -o PID,NAME | tr -d '\r' | awk -v a="$1" '$2 == a || (a == "app.drawnday" && $2 ~ /webview.*sandboxed/) {print $1}'; }
worked() { local sum=0 p; for p in $(running "$1"); do sum=$((sum + $(adb shell cat /proc/"$p"/stat | sed 's/.*) //' | awk '{print $12 + $13}'))); done; echo $sum; }
echo "| | start, ms (five times) | memory, MB | work in 20 still seconds, ms | size of the APK, KB |"
echo "|---|---|---|---|---|"
for app in app.drawnday app.drawnday.next; do
  starts=
  for _ in 1 2 3 4 5; do
    adb shell am force-stop $app; sleep 1
    starts="$starts $(adb shell am start -W -n $app/kravo.Screen | tr -d '\r' | awk '/TotalTime/ {print $2}')"
  done
  sleep 12
  memory=0
  for p in $(running $app); do memory=$((memory + $(adb shell dumpsys meminfo "$p" | tr -d '\r' | awk '/TOTAL PSS:/ {print $3; exit}'))); done
  before=$(worked $app); sleep 20; after=$(worked $app)
  adb exec-out screencap -p > "screen/cost-$app.png"
  file=next.apk; [ $app = app.drawnday ] && file=$1
  echo "| $app |$starts | $((memory / 1024)) | $(((after - before) * 10)) | $(($(stat -c %s "$file") / 1024)) |"
  adb shell am force-stop $app
done
