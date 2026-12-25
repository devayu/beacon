#!/bin/sh
export DISPLAY=:99
Xvfb :99 -screen 0 1280x900x24 >/dev/null 2>&1 &
sleep 0.5
exec dbus-run-session -- sh -c 'openbox >/dev/null 2>&1 & exec node "$@"' sh "$@"
