# Accent colour and in-place updates

## Accent colour

Settings → General adds a colour picker and Default colour reset. The selected base colour is saved on each desktop platform. Readable foreground/button/hover variants are derived for light, dark and system appearance. The selected colour therefore may be adjusted for text contrast. LED colours, wire colours and warning/error meanings keep their own settings; printed schematics remain monochrome.

## Update workflow

The existing update check still uses published, non-prerelease GitHub releases from LordSteini/PiWire. Choosing Update closes the offer and starts a background download. The editor remains usable. A status banner distinguishes download, preparation and readiness. Ready offers Restart now or Later; the restart action also remains available in Settings after dismissing the banner.

The native bridge accepts only assets from its retrieved release metadata. Automatic replacement requires the GitHub asset's SHA-256 digest, expected size and a newer semantic version. The package is cached privately and validated before the running installation is changed. Interrupted or invalid downloads do not change the app. A release without an asset digest cannot be installed automatically.

Restart now uses the normal save/discard/cancel flow. Cancelling leaves the process and installation running. A saved current project is reopened after the update restart; discarded edits are not restored. Later keeps the current app running. On normal exit, the helper applies the prepared update without relaunching. The next launch uses the new installation. A pending update surviving a crash/reboot is resumed before the editor opens. If another start occurs during installation, it yields to the helper and requests reopening after installation.

The installer helper uses a copied Python runtime outside the app being replaced. It waits for the old process to exit and prevents concurrent installers. Pending state and restart intent are persisted. Package checks are repeated before applying. Previous file-based installations remain available until a successfully started new app confirms its version and cleans the cache. Installation failures report an error and restore the previous file-based installation where replacement had begun. This is installation-failure recovery, not a guarantee to recover every possible application/OS failure.

| Package | Installation path |
| --- | --- |
| macOS DMG | Mount read-only, verify PiWire bundle identity/version and codesign, prepare a copied bundle in the background. After exit, copy to the installation volume and exchange the app with a previous-app backup. Requires a writable installed `.app` location; launch from a read-only DMG or protected location must first be installed in a writable Applications folder. |
| Windows Setup EXE | Check installer identity/version and retain the verified installer. After exit, back up the current installation and run NSIS silently into the exact existing directory, including custom paths with spaces. Verify the installed version and reopen if requested. No manual EXE launch is needed. Extraction/installation finishes during restart. |
| Linux AppImage | Validate x64 AppImage identity and embedded PiWire version. After exit, replace the current AppImage atomically on its volume and preserve execute permissions. |
| Linux DEB | Validate package name, architecture and version. Install through dpkg with desktop authorization (pkexec) when needed. The package manager owns the system installation; cancellation/failure is reported. Requires the standard `/opt/piwire` package and an authorization agent. |

Legacy portable ZIP/TAR layouts and read-only installations do not support automatic in-place replacement. Preferences and user projects live outside the replaced program files. Existing installed releases must first be upgraded to a build containing this updater; an older updater cannot gain this workflow without a one-time update.

## Verification

Offline network tests reject missing digests, wrong sizes and modified packages. Python tests cover downgrade rejection, persistent preparation, atomic replacement, corruption after staging, wrong-target rejection and restoration on replacement failure. The packaged editor checks background operation, continued editing, Later and Save cancellation using an offline update fixture. Installer CI exercises real DMG, EXE, AppImage and DEB staging/replacement in disposable installations without publishing or downloading a fake public release. The package checks do not update a developer's real PiWire installation.

References: [Electron platform update constraints](https://www.electronjs.org/docs/latest/api/auto-updater), [NSIS installer options](https://nsis.sourceforge.io/Docs/Chapter3.html), [polkit authorization](https://freedesktop.org/software/polkit/docs/master/pkexec.1.html).
