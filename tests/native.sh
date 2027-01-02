#!/bin/bash
# Tries next.apk on a phone that `adb` reaches: pages, a turned phone, typed words, a photo from a
# file, and a reminder. What lies on the surface is pressed by its place, for a phone of 1080 by
# 2400 dots; what Android shows, by its words.
set -euo pipefail
app=app.drawnday.next
mkdir -p screen
adb root > /dev/null; adb wait-for-device
adb install next.apk
home=/data/data/$app/files
adb shell am start -W -n $app/kravo.Screen > /dev/null
sleep 5
adb exec-out screencap -p > screen/0-first.png
adb shell am force-stop $app

# Two drawings; each has one color, so that it can be found on the screen.
day=$(adb shell date +%F | tr -d '\r') number=$(($(adb shell date +%s | tr -d '\r') / 86400))
python3 - "$day" "$number" <<'PY'
import json, struct, sys, zlib
day, number = sys.argv[1], int(sys.argv[2])
def png(name, color, wide, high):
    row = b"\0" + bytes(color) * wide
    part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    open(name, "wb").write(b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">2I5B", wide, high, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(row * high)) + part(b"IEND", b""))
png("one.png", (20, 180, 90), 600, 800)
png("probe.png", (30, 90, 220), 900, 600)
name = f"{day}-1000000000001.jpg"
json.dump({"goal": {"kind": "drawings", "many": 2, "days": 0}, "reminder": {"on": True, "hour": 18, "minute": 5, "days": "1111111"}, "drawings": [{"name": name, "day": number, "way": "photo", "words": ""}], "chosen": {}, "stars": {}, "minutes": {}, "phone": {"welcomed": True, "intro": day}}, open("diary.json", "w"))
PY
owner=$(adb shell stat -c %u:%g $home | tr -d '\r')
adb shell "mkdir -p $home/saved; rm -f $home/*.json"
adb push one.png "$home/saved/$day-1000000000001.jpg" > /dev/null
adb push diary.json $home/diary.json > /dev/null
adb push probe.png /sdcard/Download/probe.png > /dev/null
adb shell "chown -R $owner $home; restorecon -R $home"
adb shell "am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/probe.png" > /dev/null || true
adb shell pm grant $app android.permission.POST_NOTIFICATIONS || true

fail() {
  adb exec-out screencap -p > screen/failed.png || true
  echo "$1"
  adb logcat -d -v brief | grep -E "E/AndroidRuntime|[EW]/kravo" | cut -c1-300 | tail -40 || true
  exit 1
}
# Waits until at least $4 parts of 1000 of the screen have the color $1 $2 $3, and keeps the picture as $5.
color() {
  for _ in $(seq 15); do
    sleep 2
    adb exec-out screencap > screen/now.raw
    if python3 - "$@" <<'PY'
import struct, sys
r, g, b, want = map(int, sys.argv[1:5])
data = open("screen/now.raw", "rb").read()
wide, high = struct.unpack("<2I", data[:8])
dots = [data[16 + 4 * i:19 + 4 * i] for i in range(0, wide * high, 7)]
found = sum(all(abs(x - y) < 9 for x, y in zip(d, (r, g, b))) for d in dots) * 1000 / len(dots)
print(f"{wide} by {high}: {found:.1f} of 1000 are {r} {g} {b}")
sys.exit(found < want)
PY
    then adb exec-out screencap -p > "screen/$5.png"; return 0; fi
    wait_away
  done
  return 1
}
words() {
  adb shell uiautomator dump /data/local/tmp/w.xml > /dev/null 2>&1 || true
  adb shell cat /data/local/tmp/w.xml > screen/words.xml 2>/dev/null || true
}
# Presses what Android calls $1.
named() {
  local place a b c d
  place=$(grep -oE "(text|content-desc)=\"($1)\"[^>]*bounds=\"[^\"]*\"" screen/words.xml | grep -oE '[0-9]+' | tail -4 | paste -sd' ') || return 1
  read -r a b c d <<< "$place"
  adb shell input tap $(((a + c) / 2)) $(((b + d) / 2))
  echo "Pressed $1"
}
# A slow machine: something of the phone itself does not answer.
wait_away() { words; named Wait || true; }

adb logcat -c
adb shell am start -W -n $app/kravo.Screen > /dev/null
color 20 180 90 150 1-home || fail "The drawing is not on the home page"
adb shell dumpsys alarm | grep -q "$app" || fail "No reminder is set"

adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
color 20 180 90 80 2-side || fail "The turned phone does not have the page"
adb shell settings put system user_rotation 0
color 20 180 90 150 3-back || fail "The page did not come back"

adb shell input tap 800 600
color 20 180 90 300 4-drawing || fail "The drawing does not open"
adb shell input tap 400 1857
for i in $(seq 10); do sleep 2; words; if grep -q EditText screen/words.xml; then break; fi; named Wait || true; done
grep -q EditText screen/words.xml || fail "No window for the words"
adb shell input text lighthouse
sleep 1
adb exec-out screencap -p > screen/5-words.png
words
named OK || fail "No OK"
sleep 3
adb exec-out screencap -p > screen/6-said.png
adb shell cat $home/diary.json | grep -q lighthouse || fail "The words are not in the diary"
adb shell input keyevent BACK
color 20 180 90 150 7-home || fail "Android's way back does not lead home"

adb shell input tap 300 2046
for i in $(seq 15); do sleep 2; words; if named "probe.png|Photo taken on[^\"]*"; then break; fi; named "Show roots|Downloads|Download|Wait" || true; done
color 30 90 220 100 8-photo || fail "The chosen picture did not come"
adb shell input tap 800 2145
color 30 90 220 100 9-kept || fail "The picture was not kept"
[ "$(adb shell ls $home/saved | grep -c jpg)" = 2 ] || fail "There are not two drawings"

# A backup, everything gone, and the same again from the backup.
sums() { adb shell "cd $home/saved && sha256sum *" | tr -d '\r' | sort; }
settings() {
  adb shell input tap 920 2210
  sleep 2
  for _ in 1 2 3 4; do adb shell input swipe 540 1900 540 300 250; sleep 1; done
  sleep 2
  adb exec-out screencap -p > "screen/$1.png"
}
before=$(sums)
adb shell rm -rf "/sdcard/Download/Drawnday*"
settings 10-settings
adb shell input tap 270 1430
for i in $(seq 20); do sleep 2; words; if adb shell cat $home/diary.json | grep -q '"backup":"20'; then break; fi; named "SAVE|Save|Wait" || true; done
adb exec-out screencap -p > screen/11-backup.png
place=$(adb shell "find /sdcard/ -name 'Drawnday*.zip' 2>/dev/null" | tr -d '\r' | head -1)
[ -n "$place" ] || fail "There is no file of the backup"
adb pull "$place" backup.zip > /dev/null
python3 -I - backup.zip "$before" <<'PY'
import hashlib, sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
there = sorted("%s  %s" % (hashlib.sha256(z.read(n)).hexdigest(), n[6:]) for n in z.namelist() if n.startswith("saved/"))
assert there == sorted(sys.argv[2].split("\n")), there
print("The file holds every drawing, unchanged:", z.namelist())
PY
adb shell am force-stop $app
adb shell "rm -rf $home/saved $home/*.json"
echo '{"drawings":[],"phone":{"welcomed":true,"intro":"'"$day"'"}}' > empty.json
adb push empty.json $home/diary.json > /dev/null
adb shell "chown -R $owner $home; restorecon -R $home"
adb shell am start -W -n $app/kravo.Screen > /dev/null
sleep 4
settings 12-empty
adb shell input tap 270 1625
file=${place##*/}
for i in $(seq 20); do sleep 2; words; if adb shell cat $home/diary.json | grep -q lighthouse; then break; fi; named "${file//./\\.}|Show roots|Downloads|Wait" || true; done
sleep 1
adb exec-out screencap -p > screen/13-restored.png
[ "$(sums)" = "$before" ] || { sums; fail "What came back is not what was there"; }
adb shell cat $home/diary.json | grep -q lighthouse || fail "The words did not come back"
echo "Everything came back from the backup, unchanged."

# The opening, which has not played today, and where it ends; then the same start with motion
# graphics switched off, where nothing may move.
begin_with() {
  adb shell am force-stop $app
  echo '{"drawings":[],"phone":{"welcomed":true,'"$1"'}}' > begin.json
  adb push begin.json $home/diary.json > /dev/null
  adb shell "chown $owner $home/diary.json; restorecon $home/diary.json"
}
adb pull $home/diary.json kept.json > /dev/null
begin_with '"motion":true'
adb shell "am start -n $app/kravo.Screen > /dev/null; for i in 1 2 3 4 5 6 7 8 9; do screencap -p /data/local/tmp/o\$i.png; done"
for i in 1 2 3 4 5 6 7 8 9; do adb exec-out cat /data/local/tmp/o$i.png > screen/14-opening$i.png; done
sleep 8
adb exec-out screencap -p > screen/15-opened.png
adb shell cat $home/diary.json | grep -q "\"intro\":\"$day\"" || fail "The diary does not know that the opening has played"
begin_with '"motion":false'
adb shell am start -W -n $app/kravo.Screen > /dev/null
still=
for i in 1 2 3 4 5; do
  sleep 3
  adb exec-out screencap > screen/now.raw
  sleep 2
  adb exec-out screencap > screen/next.raw
  # Without the bar at the top, where the clock runs.
  if python3 -c 'a, b = (open("screen/" + n + ".raw", "rb").read()[16 + 1080 * 4 * 140:] for n in ("now", "next")); raise SystemExit(a != b or len(set(a[::4001])) < 3)'; then still=yes; break; fi
  wait_away
done
adb exec-out screencap -p > screen/16-still.png
rm -f screen/next.raw
[ -n "$still" ] || fail "Something moves although motion graphics are off"
# The diary with the drawings again, for cost.sh.
adb shell am force-stop $app
adb push kept.json $home/diary.json > /dev/null
adb shell "chown $owner $home/diary.json; restorecon $home/diary.json"

if adb logcat -d -v brief | grep -E "AndroidRuntime.*Process: app\.drawnday|the surface cannot|E/kravo"; then exit 1; fi
rm -f screen/now.raw
echo "The diary works without a page."
