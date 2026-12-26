# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.2] - 2026-12-26

### Security

- Runtime dependency `ws` updated to 8.23.4 (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic pong replies).

### Fixed

- Memory growth: date formatters are now built once and reused instead of at every call.

## [1.1.1] - 2026-12-24

### Security

- Runtime dependency `ws` updated to 8.23.4 (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic pong replies).

## [1.1.0] - 2026-12-13

### Added

- First version of the 1KOMMA5° Dynamic Pulse integration, created from the Gladys JavaScript template.
- Cloud access to the 1KOMMA5° account through a refresh token (the vendor login now shows a captcha), with the rotated token kept in `/data`.
- One device per system: current all-in and spot price, "below the 24 h average" and "in the cheapest window" flags, solar, grid, house and battery values, and the "Heartbeat online" state.
- Scene triggers: negative price started, price below average, cheapest window started.
- Scene actions: refresh prices, find the cheapest window, set the Heartbeat automatic mode.
- Dashboard widget "Energy overview" and the "Test the connection" button.
- Descriptions and texts in English, French, German and Spanish.

### Changed

- The SDK `@gladysassistant/integration-sdk` is already at its latest version (0.16.1).

### Removed

- The template demo devices (weather station, plug, light, switch, motion sensor, camera) and the Open-Meteo example.

[Unreleased]: https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/compare/v1.1.2...HEAD
[1.1.2]: https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/releases/tag/v1.1.0
