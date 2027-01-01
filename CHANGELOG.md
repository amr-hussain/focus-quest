# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/).

## [2.1.0] - Unreleased

### Added
- Runs on macOS and Windows as well as Linux, each with its own app icon
  (`install`).
- Can be installed as a command with `uv` or `pipx`.
- `status` command, `--no-browser` and `--version`.

### Security
- The server refuses requests from other websites. Before this, a page open in
  your browser could overwrite your saved progress.

### Changed
- `start.sh` is now a thin wrapper around a launcher shared by all platforms.
  Existing data and dock icons keep working.

## [2.0.0] - 2026-12-31

### Added
- Permanent history, project bosses, Later and repeating quests, session notes,
  Insights, weekly review, and Ride the wave.

### Changed
- The server refuses saves from a window still running an older version.

## [1.0.0] - 2026-10-29

### Added
- First version: daily quests, pomodoro timer, XP, levels, streaks, badges, and
  the Thought Parking Lot.
