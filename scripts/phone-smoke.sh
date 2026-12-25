#!/usr/bin/env bash
# Runs on a real Android system image: install, open, look for crashes, then test the background recorder.
set -u
mkdir -p phone
adb install -r -g Strengthful.apk || exit 1
adb logcat -c
adb shell am start -W -n com.strengthful.app/.MainActivity
sleep 14
adb exec-out screencap -p > phone/1-open.png
if ! adb shell pidof com.strengthful.app > /dev/null; then adb logcat -d | tail -400 > phone/crash.txt; grep -A25 "FATAL EXCEPTION" phone/crash.txt; echo "app is not running"; exit 1; fi
npx tsx scripts/phone.ts; code=$?
adb logcat -d > phone/logcat.txt
if grep -q "FATAL EXCEPTION" phone/logcat.txt; then grep -A25 "FATAL EXCEPTION" phone/logcat.txt | head -60; exit 1; fi
exit $code
