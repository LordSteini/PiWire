# PiWire

**Draw and simulate Raspberry Pi and standalone circuits on your desktop.** PiWire combines a schematic editor with offline Python GPIO, DC, and time-domain simulation powered by ngspice. It runs on macOS, Windows, and Linux.

![PiWire demo. Connect the green LED, start the simulation, and hold the pedestrian button to switch the light from green to red.](docs/media/traffic-light-demo.gif)

[Download PiWire](#install) · [Try the examples](#example-projects) · [User guide](docs/user-guide.md) · [Deutsch](docs/handbuch.md) · [Website](https://piwire.de/)

## Run your first circuit

1. Open the [traffic-light project file](Source/Beispiel-Ampel.piwire) on GitHub, select **Download raw file**, then open the downloaded file in PiWire.
2. Select **Simulation → Run** to start the included GPIO Zero program.
3. Hold the pedestrian button in the schematic. The light changes from green to red, then returns to green when you release it. Open **Measurements** to see voltage, current, and power.

PiWire includes Python and ngspice. You can try the example offline without a Raspberry Pi. The app also includes a seven-step drawing tour under **Settings → Start Introduction**.

## Install

| Platform | PiWire 2.5.0 | How to start |
| --- | --- | --- |
| macOS 13+ (Apple Silicon and Intel) | [Universal DMG](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-macOS-universal.dmg) | Drag PiWire into Applications and open it there. |
| Windows 10/11 x64 | [Installer EXE](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-Windows-x64-Setup.exe) | Run the installer and open PiWire from the Start menu. |
| Linux x86-64 (glibc 2.35+) | [DEB](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-Linux-x64.deb) · [AppImage](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/PiWire-2.5.0-Linux-x64.AppImage) | Install the DEB with your software manager, or make the AppImage executable and open it. |

[All releases](https://github.com/LordSteini/PiWire/releases) · [2.5.0 release notes](docs/piwire-2.5.0.md) · [SHA-256 checksums](https://github.com/LordSteini/PiWire/releases/download/v2.5.0/SHA256SUMS.txt) · [Apple’s guide to opening an app on macOS](https://support.apple.com/en-us/102445)

## Example projects

Choose a project below, then select **Download raw file** and open it in PiWire 2.5.0.

| Voltage divider | I²C temperature sensor | GPIO-controlled DC motor |
| --- | --- | --- |
| ![PiWire schematic of a 5 V voltage divider with two 1 kΩ resistors and a voltmeter](docs/media/voltage-divider.webp) | ![PiWire schematic of a TMP102 temperature sensor wired to the Raspberry Pi I²C header](docs/media/i2c-temperature-sensor.webp) | ![PiWire schematic of a GPIO-controlled motor with a MOSFET, flyback diode, and separate motor supply](docs/media/gpio-dc-motor.webp) |
| Simulate a 5 V source and two 1 kΩ resistors. The voltmeter reads 2.50 V. | Trace 3.3 V, ground, SDA, and SCL from the Pi to a TMP102. | Follow the GPIO signal through a low-side MOSFET and see how the flyback diode connects across the motor. |
| [Project file](docs/examples/voltage-divider.piwire) | [Project file](docs/examples/i2c-temperature-sensor.piwire) | [Project file](docs/examples/gpio-dc-motor.piwire) |

More bundled projects: [Single LED](Source/Beispiel-LED.piwire) · [Lamp](Source/Beispiel-Lampe.piwire) · [Transistor](Source/Beispiel-Transistor.piwire) · [RC circuit](Source/Beispiel-RC.piwire) · [Motor](Source/Beispiel-Motor.piwire) · [Counter](Source/Beispiel-Zaehler.piwire) · [I²C with Python](Source/Beispiel-I2C.piwire) · [SPI ADC with Python](Source/Beispiel-ADC.piwire)

[Sample SVG export](Source/Beispiel-Schaltplan.svg)

## Features

- **Draw and route.** Choose physical pins on the Raspberry Pi’s 40-pin header, place components, and edit wire corners and junctions. The editor labels GPIO and alternate functions and marks unconnected wire crossings.
- **Simulate GPIO and standalone circuits.** Solve a DC circuit without a Pi or run Python with GPIO Zero or the RPi.GPIO adapter, press buttons and toggle switches, and inspect live GPIO states, voltage, current, and power. [Simulation guide and model limits](docs/simulation.md)
- **Measure and compare.** Compare up to eight time traces with a shared cursor, export full-precision CSV, and change supported light, temperature, and potentiometer inputs during DC or Python runs. [Measurement and live-input guide](docs/simulation-workflow.md)
- **Use built-in or custom symbols.** The palette includes 96 templates, with 87 electrical models and eight functional Python bus models. Draw and share your own symbols with named terminals as `.piwire-symbol` files. [Component catalog](docs/component-catalog.md) · [Model contracts and limits](docs/simulation-completion.md)
- **Save and share.** Keep the schematic and Python together in an editable `.piwire` file, or export the drawing as a monochrome A4 PDF or SVG.
- **Work with coding agents.** PiWire’s local MCP server lets Codex, Claude Code, and other MCP clients edit projects, inspect previews, and run simulations. You can also share an open editor explicitly. [MCP setup and tools](docs/mcp.md)
- **Customize and update.** Choose an accent colour, recover unsaved projects, and prepare verified desktop updates in the background. [Settings and updates](docs/in-place-updates.md)

The interface and introductory tour are available in English and German.

## Build from source

The shared editor lives in [`Source/web/`](Source/web/). macOS uses Swift and system WebKit. Windows and Linux builds bundle a pinned Electron runtime.

```sh
cd Source
node test.cjs
python3 build.py mac
python3 build.py windows
python3 build.py linux
```

Source builds require Node.js and npm to stage the MCP dependencies. The macOS build also requires the Xcode Command Line Tools. `python3 build.py mac-dev` builds a separate local test app. Windows and Linux builds verify the Electron archive checksum. To stage release artifacts, run `python3 package.py <mac|windows|linux> ../release-assets` after each build.

[MIT License](LICENSE)
