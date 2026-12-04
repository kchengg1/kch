# MacMonitor (`apps/mac-monitor`)

A lightweight, native macOS menu bar CPU & memory monitor (iStat Menus–style) with live stacked mini graphs, built in Swift with AppKit + SwiftUI.

## Features

- **Menu bar mini live graphs**:
  - **CPU**: live scrolling stacked history graph (System in coral-red, User in blue) + optional compact `%` readout.
  - **Memory**: live scrolling stacked history graph (Wired in amber, App Memory in green, Compressed in purple) + `%` utilization and compact `GB used` / `GB free` readout.
  - Supports both **Color** and **Monochrome** (native macOS template) menu bar styles.
- **Rich popover dashboard**:
  - Live 60-sample stacked area charts for CPU and Memory.
  - Per-core activity bars + 1m / 5m / 15m load averages + uptime.
  - Activity Monitor–accurate memory breakdown (App, Wired, Compressed, Cached, Free, Swap) and kernel memory pressure badge (`Normal` / `Warning` / `Critical`).
  - Top 5 CPU and Top 5 Memory processes (sampled only while the popover is open to keep background CPU usage near zero).
  - Quick controls for menu bar visibility, refresh interval (`1s` / `2s` / `5s`), Launch at Login, and Activity Monitor shortcut.
- **No Dock icon**: runs as an accessory menu bar app (`LSUIElement = true`).

## Commands

From the monorepo root:

```bash
# Run directly from SwiftPM (dev)
pnpm mac-monitor:dev

# Run unit tests
pnpm mac-monitor:test

# Build release MacMonitor.app bundle at apps/mac-monitor/build/MacMonitor.app
pnpm mac-monitor:build

# Build, install to /Applications/MacMonitor.app, and launch
pnpm mac-monitor:install
```

Or directly inside `apps/mac-monitor`:

```bash
swift test
swift run MacMonitor
./scripts/build-app.sh --install --open
```

## Requirements

- macOS 14+ (Sonoma or newer)
- Swift 6 toolchain (Xcode or Command Line Tools)
