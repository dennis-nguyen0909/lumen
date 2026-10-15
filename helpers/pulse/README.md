# lumen-pulse

Tiny macOS helper that taps system audio output and prints a live spectrum for the Lumen music pulse.

Build (macOS 14.2+, needs `swiftc`):

    swiftc -O -o .build/lumen-pulse helpers/pulse/main.swift

Run: `lumen-pulse [--bands N] [--fps F]` (bands 4..64, default 24; fps 10..60, default 30).

Protocol (one text line each, flushed):

- `R <sampleRate> <bands>` once when the tap is running
- `L v1,v2,...,vN` per frame, values 0..1 with 2 decimals, log-spaced 40 Hz to 16 kHz
- `E <message>` on error, then exit code 1

Exits when its parent dies, stdout closes, or (with --watch-stdin) stdin closes, on SIGTERM/SIGINT/SIGHUP, or when stdout is closed.

Permission: allow your terminal app under System Settings > Privacy & Security > System Audio Recording. Without it the tap fails with `E permission ...`. macOS shows a purple recording dot while the tap is active.
