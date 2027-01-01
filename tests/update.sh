#!/usr/bin/env bash
# On a phone (an emulator that allows `adb root`): nobody loses a drawing.
#   tests/update.sh OLD.apk NEW.apk        OLD is the version that people have now
# The old version has drawings, then the new one comes over it. That writes a backup with Android's
# own choice of a place, is removed with all its files, and gets everything back from the backup.
set -euo pipefail
old="$1" new="$2" app=app.drawnday home=/data/data/app.drawnday/files
mkdir -p screen

words() {
  adb shell rm -f /data/local/tmp/screen.xml
  adb shell uiautomator dump /data/local/tmp/screen.xml > /dev/null 2>&1 || true
  adb shell cat /data/local/tmp/screen.xml > screen/words.xml 2>/dev/null || true
}
# The middle of the last thing on the screen that is called $1, if it is there.
tap() {
  local place left top right low
  place=$(grep -oE "(text|content-desc)=\"($1)\"[^>]*bounds=\"[^\"]*\"" screen/words.xml | grep -oE '[0-9]+' | tail -4 | paste -sd' ') || return 1
  read -r left top right low <<< "$place"
  # Nothing of it is on the screen, or only a strip.
  [ $((low - top)) -gt 20 ] || return 1
  adb shell input tap $(((left + right) / 2)) $(((top + low) / 2))
  echo "Pressed $1"
}
# Looks until $1 is on the screen, and presses $2, $3 and so on in the meantime, if they are there.
until_there() {
  local want="$1" button
  shift
  for _ in $(seq 40); do
    sleep 2
    words
    if grep -qE "$want" screen/words.xml; then return 0; fi
    for button in "$@" Wait; do if tap "$button"; then break; fi; done
  done
  fail "It did not come: $want"
}
fail() {
  adb exec-out screencap -p > screen/failed.png || true
  echo "$1. This is on the screen:"
  grep -oE '(text|content-desc)="[^"]+"' screen/words.xml || true
  adb logcat -d -v brief | grep -iE "kravo|drawnday|chromium|AndroidRuntime" | tail -40 || true
  exit 1
}
# Scrolls the page until $1 can be pressed, and presses it.
find_and_tap() {
  for _ in $(seq 12); do
    words
    if tap "$1"; then return 0; fi
    tap Wait || adb shell input swipe 500 1500 500 900 400
    sleep 1
  done
  fail "There is no $1"
}
sums() { adb shell "cd $home/saved && sha256sum *.jpg *.ora *.png" | tr -d '\r' | sort; }
start() { adb shell am start -W -n $app/kravo.Screen > /dev/null; }

adb root > /dev/null
adb wait-for-device
adb uninstall $app > /dev/null 2>&1 || true
adb install "$old"
start
until_there "How much each day"
adb shell am force-stop $app

# Two drawings, one with layers, and a sheet that is not finished.
day=$(adb shell date +%F | tr -d '\r') number=$(($(adb shell date +%s | tr -d '\r') / 86400))
make=$(mktemp -d)
adb exec-out screencap -p > "$make/$day-1000000000001.jpg"
cp "$make/$day-1000000000001.jpg" "$make/$day-1000000000002.jpg"
cp "$make/$day-1000000000001.jpg" "$make/draft-5.png"
head -c 3000000 /dev/urandom > "$make/$day-1000000000002.ora"
head -c 2000000 /dev/urandom > "$make/draft-5.ora"
cat > "$make/diary.json" <<JSON
{"goal":{"kind":"drawings","many":5,"days":0},"reminder":{"on":false,"hour":18,"minute":0,"days":"1111111"},"drawings":[{"name":"$day-1000000000001.jpg","day":$number,"way":"photo","words":"A lighthouse"},{"name":"$day-1000000000002.jpg","day":$number,"way":"drawn","words":""}],"chosen":{},"stars":{"$day-1000000000001.jpg":4},"minutes":{},"phone":{"timer":0,"draft":"draft-5.png","reminded":"","welcomed":true,"intro":"","sheet":[1500,2000],"colors":[],"newest":""}}
JSON
owner=$(adb shell stat -c %u:%g $home | tr -d '\r')
adb shell mkdir -p $home/saved
for f in "$make"/*.jpg "$make"/*.ora "$make"/*.png; do adb push "$f" $home/saved/ > /dev/null; done
adb push "$make/diary.json" $home/diary.json > /dev/null
adb shell "rm -f $home/diary.copy.json; chown -R $owner $home; restorecon -R $home"
before=$(sums)
echo "$before"
[ "$(wc -l <<< "$before")" = 5 ] || fail "The drawings are not on the phone"
start
until_there "2 of 5 drawings today"

echo "--- the new version comes over the old one"
# From here on the log is that of the new version: nobody can mend the old one any more.
adb logcat -c
adb install -r "$new"
start
until_there "2 of 5 drawings today"
[ "$(sums)" = "$before" ] || { sums; fail "The update changed or removed a drawing"; }
echo "Every drawing is there after the update, unchanged."
adb exec-out screencap -p > screen/updated.png

echo "--- a backup"
adb shell rm -rf "/sdcard/Download/Drawnday*"
until_there "Each week" Settings
find_and_tap "Make a backup"
until_there "The backup is written, with 2 drawings|Last backup" "SAVE|Save"
adb exec-out screencap -p > screen/backup.png
# Wherever Android put it.
place=$(adb shell "find /sdcard/ -name 'Drawnday*.zip' 2>/dev/null" | tr -d '\r' | head -1)
[ -n "$place" ] || fail "There is no file of the backup"
file=${place##*/}
adb shell "ls -l '$place'"
adb pull "$place" "$make/backup.zip"
python3 -I - "$make/backup.zip" "$before" <<'PY'
import hashlib, sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
there = sorted("%s  %s" % (hashlib.sha256(z.read(n)).hexdigest(), n[6:]) for n in z.namelist() if n.startswith("saved/"))
assert there == sorted(sys.argv[2].split("\n")), there
print("The file holds every drawing, unchanged:", z.namelist())
PY

echo "--- removed with everything, and back"
adb uninstall $app
adb install "$new"
start
until_there "How much each day"
until_there "0 of 1 drawing today" Start
until_there "Each week" Settings
find_and_tap "Restore"
until_there "2 drawings came back" "${file//./\\.}" "Show roots" "Downloads"
adb exec-out screencap -p > screen/restored.png
[ "$(sums)" = "$before" ] || { sums; fail "What came back is not what was there"; }
adb shell cat $home/diary.json | grep -q '"A lighthouse"' || fail "The words did not come back"
if adb logcat -d -v brief | grep -E 'AndroidRuntime.*Process: app\.drawnday|CONSOLE.*Uncaught'; then adb logcat -d -v time | grep -E 'START u0.*drawnday|Start proc.*app.drawnday|Uncaught' | cut -c1-200; exit 1; fi
echo "Everything came back from the backup, unchanged."
