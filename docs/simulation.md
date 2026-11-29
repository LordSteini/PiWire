# GPIO and DC simulation

[User guide](user-guide.md) · [Deutsch](handbuch.md)

PiWire's **Simulation** mode runs Python against the circuit you drew. Python, ngspice 47, GPIO Zero 2.0.1 and colorzero 2.0 are bundled for offline use. No Raspberry Pi, Python installation, ngspice installation or cloud account is needed.

## Run your first circuit

1. Open the bundled **Traffic light with pedestrian button** project, or draw a supported circuit.
2. Select **Simulation**. The component palette and properties give way to the Python editor, console, GPIO table and electrical measurements. Wiring is locked in this mode.
3. Paste Python, open a UTF-8 `.py` file, or insert an example. The traffic-light project includes code. A blank editor runs the electrical circuit without a control program.
4. Select **Run**. Hold a button with the mouse or focus it and hold **Space**/**Enter**. Switches toggle on each activation.
5. Inspect voltage/current on the drawing and voltage/current/power in **Measurements**. The GPIO table shows BCM number, physical pin, mode, voltage and logic level.
6. Select **Stop** to terminate the program and reset GPIOs and switches. **Reset** also clears displayed results and the console. Return to **Draw** to edit the circuit.

Python code is saved with the `.piwire` project. **Save Python** also exports a standalone `.py` file. Opening a project never executes its code automatically. Changes made while a program runs take effect on the next Run, as indicated above the editor. Errors identify the source line where possible and keep the traceback in the console.

The example pins are **BCM** numbers: red 17 (physical 11), yellow 27 (physical 13), green 22 (physical 15), pedestrian button 23 (physical 16), and ground physical 25. Other example programs use GPIO17; adjust them to your drawing.

## Supported programs

| Interface | Included support |
| --- | --- |
| Standard Python | Python 3.12, including normal imports, loops, conditions, functions, threads and standard-library modules |
| GPIO Zero 2.0.1 | Real library with a PiWire pin factory; digital inputs/outputs, LED, Button, PWMLED and pin events |
| RPi.GPIO adapter | BCM/BOARD numbering, setup, input/output, channel lists, cleanup, event detection/callbacks, wait_for_edge and PWM duty cycle |

The GPIO transport is independent of these adapters. Additional libraries/languages can be added without replacing the circuit engine. This release does **not** provide arbitrary Raspberry Pi OS compatibility, `/dev` hardware emulation or all third-party packages. GPIO Zero classes that need unsupported peripherals are not guaranteed to work. SPI requests are rejected explicitly. I²C/SPI/UART devices are not simulated. Mock-pin debounce timing, contact bounce, hardware interrupts and real-time timing guarantees are not modeled.

Python runs locally with your user permissions in a separate interpreter. It is **not a security sandbox**: run only trusted code. Stop forcibly terminates the worker, so Python `finally` blocks are not guaranteed to run. PiWire resets its virtual GPIO state itself. Separate execution keeps an infinite loop from blocking the editor.

## Supported electrical models

| Model | Behavior |
| --- | --- |
| Resistor | Resistance from the value field, such as `330 Ω`, `4.7 kΩ`, `4,7 kΩ` or `1M` |
| LED and diode | Generic diode characteristics; polarity matters |
| Switch/button | Latching, momentary, normally closed and changeover contacts |
| Supply/battery | Voltage from the value field, such as `3.3 V` or `5 V` |
| Ground/junction | Common reference and explicit electrical connections |
| Voltmeter/ammeter | High-impedance voltage and low-impedance current measurement |
| Raspberry Pi | 3.3 V GPIO, 3.3/5 V power rails, pull resistors and shared grounds |

Custom two-terminal symbols can select a model in **Properties**. Terminal 1 maps to A/+ and terminal 2 to K/−. Their value field supplies resistance or source voltage where applicable. Unsupported parts are dimmed and listed as **not simulated**. They are omitted from the electrical calculation, so results for such circuits are incomplete. No raw SPICE statements are accepted from project value fields.

Only terminals joined by wires or explicit junctions are connected. Crossing lines alone do not create a connection. One Raspberry Pi is supported per simulated circuit. The GPIO table uses BCM numbers; the drawing identifies physical header numbers.

## Accuracy and limits

ngspice calculates DC operating points after changes. Capacitor/inductor transients, motors, relays, transistor models, thermal effects, CPU execution and time-domain signal plots are not included. PWM is an **averaged voltage**, not individual pulses; nonlinear loads under PWM may differ substantially from real hardware.

GPIO outputs use 3.3 V sources with 50 Ω series resistance, pull resistors use 50 kΩ, and rails/external sources include 0.05 Ω series resistance. Tiny leakage resistors stabilize floating nodes. Unconnected inputs have no modeled noise or metastability. These are illustrative models, not manufacturer-certified board models.

Basic overload warnings use fixed illustrative thresholds: LED forward current above 20 mA or reverse voltage below −5 V, resistor dissipation above 0.25 W and output GPIO current above 16 mA. They do not cover every unsafe circuit or universal component ratings. An overload does not destroy the simulated component. Consult the actual board/component datasheet before building hardware.

## Build and validation

Runtime sources, checksums and build flags are recorded under each bundled runtime. `stage_runtime.py` downloads a SHA-256-pinned portable Python archive and builds a SHA-256-pinned, headless ngspice source archive. ngspice is built without X11, readline or OpenMP dependencies. Its complete source archive and notices are included. GPIO libraries retain their distribution notices.

```sh
cd Source
python3 simulation/stage_runtime.py
node test.cjs
node simulation/tests/topology.cjs
# Use the staged runtime's Python for integration tests.
python3 simulation/check_bundle.py simulation
python3 build.py mac-dev simulation
```

Build Windows runtimes in MSYS2 MINGW64 with gcc/make/bison/flex and Python available. Source builds require a development toolchain; downloaded application packages require none. Universal Mac builds require both `macos-arm64` and `macos-x86_64` runtime directories. Packaged-app checks strip development Python/ngspice overrides and run a real interactive circuit using only bundled dependencies.

## Installation packages

- **Windows 10/11 x64:** run `PiWire-2.3.0-Windows-x64-Setup.exe`. It installs per user without an administrator prompt, adds a Start menu shortcut, registers the application for `.piwire` files and includes an uninstaller. Unknown files created inside the installation folder are preserved on uninstall.
- **Linux x86-64, glibc 2.35+:** the DEB integrates PiWire into the application menu and registers project files. It declares ordinary desktop-library dependencies; Python and ngspice are bundled. AppImage is the portable alternative and requires FUSE (or extraction) and a kernel configuration that supports Chromium's namespace sandbox. On Ubuntu systems that restrict user namespaces, use the DEB, which installs Chromium's sandbox helper with its required ownership/permissions.
- **macOS 13+, Apple Silicon/Intel:** open the universal DMG and drag PiWire into Applications. Both architectures' Python/ngspice runtimes are included. Open the installed app from Applications.

The candidate Mac app is ad-hoc signed, not notarized. Windows publisher signing is not configured. Platform signing/notarization requires the owner's signing credentials; the build does not bypass operating-system checks.
