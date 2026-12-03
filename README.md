# PiWire

PiWire is a desktop circuit editor and electronics simulator for Raspberry Pi and standalone circuits. Place components, connect pins, adjust wire routes, and share the result as an editable project, PDF, or SVG. The editor and simulation work offline, with Python and ngspice included. The interface and introductory tour are available in German and English.

[Releases](https://github.com/LordSteini/PiWire/releases) · [User guide](docs/user-guide.md) · [Coding agents (MCP)](docs/mcp.md) · [Deutsch](docs/handbuch.md) · [Release notes](docs/piwire-2.5.0.md)

![PiWire editor on macOS showing the traffic-light schematic with a selected wire](docs/screenshots/02-traffic-light-editor.webp)

## Install

| Platform | Package | How to start |
| --- | --- | --- |
| macOS 13+ on Apple Silicon or Intel | [Universal DMG 2.5.0](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-macOS-universal.dmg) | Drag PiWire into Applications, then open it there. |
| Windows 10/11 x64 | [Installer EXE 2.5.0](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-Windows-x64-Setup.exe) | Run the installer; use PiWire from the Start menu. |
| Linux desktop x86-64 (glibc 2.35+) | [DEB 2.5.0](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-Linux-x64.deb) · [AppImage 2.5.0](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-Linux-x64.AppImage) | Install the DEB using your software manager, or mark the AppImage executable and open it. |

[2.5.0 SHA-256 checksums](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/SHA256SUMS.txt) · [Apple’s guide to opening an app on macOS](https://support.apple.com/en-us/102445)

## First schematic

The seven-step tour uses an **editable traffic light with three LEDs, a pedestrian button, and a shared ground**. Use **End Tour** or **Esc** at any step. After the first tour, the example stays open for editing. Replay it from **Settings → Start Introduction** and return to your current project afterward. On later starts, **New Schematic** opens with the Raspberry Pi and all 40 physical header pins.

[Editable traffic light](Source/Beispiel-Ampel.piwire) · [Simpler LED example](Source/Beispiel-LED.piwire) · [Sample SVG export](Source/Beispiel-Schaltplan.svg)

| Introduction | Custom symbol editor |
| --- | --- |
| ![First step of the PiWire tour with the traffic-light example](docs/screenshots/01-introduction.webp) | ![PiWire’s custom symbol editor showing a temperature-sensor symbol and two terminals](docs/screenshots/03-custom-symbol-editor.webp) |

## Features

- **Coding agents.** Use the bundled local MCP server to edit projects, inspect previews, run simulations and share an open editor with Codex, Claude Code or another MCP client. [Setup and tools](docs/mcp.md)
- **Offline simulation.** Switch between Draw and Simulation, run a DC circuit without a Pi or Python, or run Python with GPIO Zero or the RPi.GPIO adapter, and interact with buttons and switches. Python and ngspice are included.
- **Time traces and live inputs.** Compare up to eight measured curves with a shared cursor, export full-precision CSV and change supported light, temperature and potentiometer inputs during DC/Python execution.
- **Appearance and updates.** Choose a custom accent colour, use project recovery and expanded settings, and prepare verified desktop updates in the background with Restart now or Later.
- **Live electrical readings.** Inspect GPIO states and component voltage, current and power, with basic overload warnings. Open/save Python files or keep code inside the project.
- **GPIO layout.** Choose physical header pins individually or as ranges. The editor shows GPIO and alternate-function labels and aligns terminals to the grid.
- **Routing and junctions.** Connect terminals, place corners on the grid, drag wire segments or corner handles, and connect to an existing wire to create a junction. Shift-click starts from an existing wire. Automatic routing looks for separate tracks and uses a gap to mark unconnected crossings.
- **Component editing.** Use 96 categorized built-in templates including resistors, LEDs, passive parts, relays, switches, power sources, test instruments, and GPIO modules. Resistance appears inside the symbol. Customize LED colors and hide component names or values independently.
- **Own symbols.** Draw lines, rectangles and ellipses, then place named terminals. Save symbols in the local palette, share editable `.piwire-symbol` files, or export a vector SVG. Projects carry the geometry of custom symbols they use.
- **Workspace.** Collapse the palette and inspector, rename a project by clicking its title, copy and paste components, and undo or redo edits. Native menus group file actions, view controls and help.
- **Project files and exports.** Save an editable `.piwire` project or create a monochrome A4 PDF or SVG. On macOS, PiWire registers as an editor for its project files and provides a document icon plus a Quick Look thumbnail extension.
- **Settings and help.** Switch between German and English, control GitHub update checks, reopen the tour, or browse the help by topic.

[Component inventory, properties, compatibility and model coverage](docs/component-catalog.md). 87 templates have electrical models; eight more have functional Python bus models. Run Pi-free circuits, RC/motor time traces, logic or the I²C/SPI examples. Custom symbols require an assigned model. [Complete model contracts and limits](docs/simulation-completion.md). [Model definitions and limitations](docs/dc-models.md).

Simulation uses simplified electrical models. The reference for pinouts and electrical limits is the datasheet of the board or component you are using. The palette uses IEC-style symbols.

## Circuit, time-domain and GPIO simulation

Switch to Simulation to run Python, press buttons in the schematic and inspect GPIO states and voltage/current/power. Python and ngspice are bundled. [Instructions, supported APIs and model limits](docs/simulation.md).

PiWire is available for Windows, macOS and Linux. Downloads are public and do not require a GitHub account.

## Build from source

The shared editor lives in [`Source/web/`](Source/web/). macOS uses Swift and system WebKit. The Windows and Linux builds bundle a pinned Electron runtime.

```sh
cd Source
node test.cjs
python3 build.py mac
python3 build.py windows
python3 build.py linux
```

Source builds require Node.js and npm to stage the MCP dependencies. The macOS build also requires the Xcode Command Line Tools. `python3 build.py mac-dev` builds a separate local test app. Windows and Linux builds verify the Electron archive checksum. To stage release artifacts, run `python3 package.py <mac|windows|linux> ../release-assets` after each build.

[MIT License](LICENSE)


Compare up to eight measured curves, export full-precision CSV and change environmental inputs during DC/Python runs. [Measurement and live-input workflow](docs/simulation-workflow.md).

Choose a custom accent colour and prepare verified updates in the background, then restart now or later. [Appearance, in-place update workflow and supported package layouts](docs/in-place-updates.md).
