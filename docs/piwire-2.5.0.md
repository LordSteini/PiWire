# PiWire 2.5.0 — Electronics simulation and in-place updates

Build and simulate electronics with or without a Raspberry Pi. This release expands the categorized palette to **96 drawing templates**, adds electrical and functional models across the predefined catalog, and makes measurement, settings and desktop updates easier to use.

## Circuits and simulation

- Start an empty electronics circuit or a Raspberry Pi project. The battery–switch–lamp example runs without a Pi, Python or an explicit ground symbol.
- Use 87 electrical models and eight functional Python bus devices, including reactive parts, transistors, analog functions, motor/relay/fuse dynamics, logic, I²C sensors/OLED and SPI ADC devices. Custom symbols require an assigned model.
- Explore finite time-domain traces with a shared mouse/keyboard cursor, compare up to eight measured components and export full-precision CSV.
- Change potentiometer position, light, temperature or supported sensor input during DC/Python execution without changing the saved project.
- Open bundled lamp, transistor, RC, motor, counter, I²C and ADC examples.
- Unsupported models, invalid values and shorted sources block incomplete calculations. Failed calculations, Stop and Reset clear stale measurements; overload indications remain available.

Models are simplified and generic. Functional bus contracts do not reproduce physical serial waveforms, and Python execution and finite time-domain analysis remain separate. The palette uses IEC-style symbols; exact individual IEC symbol references remain unverified. Consult the component datasheet for physical pinouts and limits.

## Settings and appearance

- Choose any accent colour, with readable variants for light, dark and system appearance and a default-colour reset.
- Use the expanded settings and project recovery, startup preferences, default wire colour, selected/all/hidden readings, Python wrapping/gutter and MCP access controls.
- Keep existing project terminal definitions compatible. New component kinds require PiWire 2.5.0 or later.

## Desktop updates

Choose Update to download and prepare a verified package in the background while continuing to edit. When it is ready, choose **Restart now** or **Later**. Restart uses the usual save/discard/cancel flow and restores the saved current project. A prepared update is applied after normal exit, so the next start uses the new version.

**One-time upgrade:** versions before 2.5.0 need their existing download/install procedure once to receive this updater. Future updates require a supported writable installation and a SHA-256 digest in the release metadata. Linux DEB updates can ask for system authorization. Legacy portable archives and apps running from a read-only DMG cannot replace themselves. Installation-failure recovery is included; this is not guaranteed rollback for every application or operating-system failure.

## Downloads

| Platform | Package |
| --- | --- |
| macOS 13+ on Apple Silicon or Intel | Universal DMG; drag PiWire into a writable Applications folder and open it there |
| Windows 10/11 x64 | Per-user Setup EXE |
| Linux desktop x86-64, glibc 2.35+ | DEB or executable AppImage |

The macOS application is ad-hoc signed; the Windows installer is unsigned. `SHA256SUMS.txt` accompanies all four packages.

## Validation

All eight jobs in the [cross-platform verification run](https://github.com/LordSteini/PiWire/actions/runs/47066144892) passed. This includes 105 Python tests on Linux, Windows and both Mac architectures; editor, theme, download and MCP checks; real packaged-editor interaction and project restoration; and actual offline update replacement from DMG, EXE, AppImage and DEB in disposable installations. Release packages are the exact verified build artifacts; the publishing workflow checks that the program source is unchanged and validates their checksums before publishing.

[User guide](https://github.com/LordSteini/PiWire/blob/v2.5.0/docs/user-guide.md) · [Component inventory](https://github.com/LordSteini/PiWire/blob/v2.5.0/docs/component-catalog.md) · [Model contracts and limits](https://github.com/LordSteini/PiWire/blob/v2.5.0/docs/simulation-completion.md) · [Measurement workflow](https://github.com/LordSteini/PiWire/blob/v2.5.0/docs/simulation-workflow.md) · [Update requirements](https://github.com/LordSteini/PiWire/blob/v2.5.0/docs/in-place-updates.md)
