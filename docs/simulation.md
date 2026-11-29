# Simulation preview

PiWire now has separate **Draw** and **Simulation** modes. Simulation opens a Python editor, console and measurement table beside the existing schematic. Run the program, press a momentary button or toggle a switch in the drawing, and inspect component voltages, branch currents and power. Drawing and routing are locked while in Simulation mode. Code is saved inside the `.piwire` project; it never runs automatically when opening a file.

## Development setup

This is a development preview, not a published release. The desktop bridge works in the native macOS app and Electron builds on Windows/Linux. The macOS CI preview stages Python, ngspice, GPIO Zero and their dependency notices into the app for the runner architecture. Source builds and Windows/Linux currently require **Python 3.10+**, **ngspice**, and the packages in `Source/simulation/requirements.txt`:

```sh
python3 -m pip install -r Source/simulation/requirements.txt
# macOS
brew install ngspice
# Debian / Ubuntu
sudo apt install ngspice
```

On Windows, install Python and the ngspice executable, then place them on PATH. `PIWIRE_PYTHON` selects a Python executable; `PIWIRE_NGSPICE` selects the ngspice executable. The desktop hosts also recognize staged runtimes under `Source/simulation/runtime/`. Build scripts copy the simulation service and staged dependencies into the app. `stage_macos.py` stages the standalone Python archive with a pinned SHA-256 and relocates ngspice and its non-system dynamic libraries. This preview is architecture-specific even though the native Swift host is universal. Cross-platform release bundling remains future work.

```sh
cd Source
node test.cjs
node simulation/tests/topology.cjs
PIWIRE_REQUIRE_NGSPICE=1 python3 -m unittest discover -s simulation/tests -v
python3 simulation/stage_macos.py
python3 build.py mac-dev simulation
```

## First circuit

Open `Source/Beispiel-Ampel.piwire`, enter Simulation mode, and start the prefilled code. The traffic-light LEDs use BCM 17, 27 and 22. The pedestrian button uses BCM 23 and closes to ground; GPIO Zero's Button enables its pull-up. Hold the button to change from green to red. Release it to return to green.

Python runs locally with the current user's permissions, in a separate interpreter. This is process separation, **not a security sandbox**: only run trusted programs. Stop kills the interpreter and resets GPIOs and switches. Infinite loops cannot block the editor. On Unix the worker has its own process group, which Stop terminates as well.

## Compatibility

The electrical engine and GPIO transport are independent of the language adapters:

- **GPIO Zero 2.0.1:** the actual library runs against a custom pin factory. Digital inputs/outputs, LED, Button, edge callbacks and PWM-capable pins connect to the electrical circuit. Device classes needing unimplemented peripherals are not guaranteed to work. SPI is explicitly rejected.
- **RPi.GPIO adapter:** BCM/BOARD numbering, setup, input/output (single or multiple channels), cleanup, edge detection/callbacks, wait_for_edge and PWM duty cycle are implemented. This is a compatibility layer, not the original Raspberry Pi binary module. It does not expose real host GPIOs.
- **Other languages/backends:** not implemented yet. The structured GPIO command protocol allows more adapters without changing the circuit engine. I²C, SPI and UART peripherals are not simulated in this preview.

## Electrical scope and limits

ngspice computes DC operating points after GPIO and switch changes. Models currently cover resistors, generic LEDs/diodes, supplies/batteries, momentary and latching switches, normally closed and changeover contacts, ground, junctions and voltage/current meters. All Raspberry Pi grounds share the reference node. Only connected terminals and explicit junctions create electrical connections; crossing lines alone do not.

GPIO outputs are modeled as 3.3 V sources with 50 Ω series resistance. Pull resistors use 50 kΩ. Power rails and external supplies include 0.05 Ω series resistance. Tiny leakage resistors stabilize floating nodes. These are illustrative defaults, not board- or manufacturer-certified models. Floating inputs currently resolve through that leakage; no noise or metastability is modeled.

PWM uses **averaged output voltage**. It does not simulate individual pulses or accurately predict nonlinear loads under PWM. No transient capacitor/inductor analysis, thermal simulation, precise timing, CPU emulation or full Raspberry Pi OS is provided.

Basic warnings flag LED forward current over 20 mA/reverse voltage below −5 V, resistor dissipation over 0.25 W, and output GPIO current over 16 mA. These are preview thresholds, not universal component ratings. An overload does not destroy the model.

Custom two-terminal symbols can choose a model in Properties, with terminal 1 as A/+ and terminal 2 as K/−. Their value field supplies the resistance or source voltage where applicable. Unsupported components are dimmed and listed as **not simulated**; they are omitted electrically. Results for such circuits are therefore incomplete. No raw SPICE text is accepted from project values.

## Licenses

PiWire remains MIT licensed. ngspice is an external dependency; its distribution includes its own license notices. GPIO Zero and colorzero retain their upstream licenses. A release that bundles these dependencies must preserve the corresponding notices and runtime licenses.

macOS builds now require staged dependencies and fail rather than creating an incomplete app. Each built app is checked with only its internal Python/ngspice and a system-only PATH. CI repeats that check on the extracted ZIP, including an interactive GPIO Zero button/LED circuit.
