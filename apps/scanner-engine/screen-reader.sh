#!/bin/sh
# A screen big enough for Beacon's largest size, a session bus and a window manager.
export DISPLAY=:99
rm -f /tmp/.X99-lock
Xvfb :99 -screen 0 1920x1200x24 >/dev/null 2>&1 &
sleep 0.5
DBUS_SESSION_BUS_ADDRESS=$(dbus-daemon --session --fork --nosyslog --print-address 2>/dev/null)
export DBUS_SESSION_BUS_ADDRESS
openbox >/dev/null 2>&1 &
# Takes the place of this shell, so a stop signal reaches the worker and it can tidy up.
exec node "$@"
