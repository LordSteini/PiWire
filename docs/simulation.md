# Circuit and GPIO simulation

[User guide](user-guide.md) · [Deutsch](handbuch.md) · [Component catalog](component-catalog.md)

PiWire calculates DC operating points and finite time-domain traces with bundled ngspice 47. Python, GPIO Zero 2.0.1 and colorzero 2.0 are included for optional GPIO programs. The desktop and MCP use the same circuit engine offline.

## Circuit without a Raspberry Pi

1. Start a **New circuit → Empty circuit**, or select the battery–switch–lamp circuit example and Load in Simulation. The editable example is also shipped as `Beispiel-Lampe.piwire`.
2. Select **Circuit only**. Python controls are hidden; GPIO rows are hidden when the project has no Pi.
3. Select **Run**, then click the switch or focus it and press Space/Enter. The lamp responds to its calculated power. Measurements include voltage, current and power.
4. **Stop** ends the active session, clears measurements and disables contact interaction. **Reset** also clears the console and error display. Return to Draw to edit.

No Python code is executed in Circuit-only mode, even if a project contains a saved program. Blank Python code also runs the electrical circuit without launching a Python worker. The pure DC session remains active until Stop, rather than reporting completion while its contacts are still interactive.

A ground symbol is optional for isolated circuits. Each electrically disconnected island receives its own numerical reference, preferring the negative terminal of a battery/supply. The UI identifies automatic references. This does not create a wire or merge unrelated nets. Node voltages from separate islands are relative to their respective references; component voltages are always terminal differences. Explicit grounds and Pi grounds continue to share node zero.

## Model completeness and errors

The coverage indicator counts components with an assigned model. **Any drawing-only component blocks calculation**, including a disconnected unsupported component. The desktop identifies it and disables Run; MCP rejects the start request. All predefined catalog templates now have electrical or functional bus contracts; unassigned custom symbols still block calculation. See [complete model coverage and limits](simulation-completion.md).

Directly shorted battery/supply terminals also block calculation. Unconnected terminals are reported, but deliberately open connections remain allowed. A circuit without a source reports that its readings will be zero. Electrical values are validated before ngspice is launched, with the affected component identified in the error.

A solver timeout (5 seconds), missing runtime, invalid value or incomplete/non-finite solver output never leaves previous measurements visible. A new run can be started after correcting the drawing. A Python error identifies the source line where possible; its traceback remains in the console.

## Electrical models

| Model | Current behavior |
| --- | --- |
| Resistor | Positive resistance parsed from `value`, e.g. `330 Ω`, `4.7 kΩ`, `4,7 kΩ`, `1M` |
| Lamp | Hot-filament resistance `R = rated voltage² / rated power`; power defaults to 1 W and is editable for the built-in lamp |
| LED / diode | Generic diode characteristics; polarity matters; the value label does not load a manufacturer model |
| Switch / button | Latching, momentary, normally closed and changeover contacts |
| Battery / DC supply | Voltage from `value`, including configurable battery internal resistance and supply current limiting |
| Ground / junction | Common explicit reference and explicit electrical connections |
| Voltmeter / ammeter | High-impedance voltage and low-impedance current measurement |
| Raspberry Pi | 3.3 V GPIO, 3.3/5 V rails, pull resistors and common grounds |

Lamp brightness is proportional to calculated power relative to rated power, clamped to 0–100%. The lamp warns above 105% of rated power. This simple resistive model has no thermal inertia, cold-filament inrush or physical destruction. Changing the built-in lamp's rated power changes its electrical resistance. Additional properties without an active model remain drawing data only and are identified in the inspector.

Custom two-terminal symbols may select an available model. Terminal 1 maps to A/+ and terminal 2 to K/−. A custom lamp takes its rated voltage from `value` and uses the default 1 W rating. Raw SPICE statements are never accepted from value fields. Only wires and explicit junctions connect terminals; crossing lines alone do not connect. One Raspberry Pi per circuit is supported.

Power follows the passive sign convention: positive power is absorbed by the component, negative power is delivered (for example by a battery). Tiny leakage through numerical stabilization and open-contact resistance can produce nonzero readings close to zero.

## Additional generic DC devices

The original thirty DC templates are included in the completed catalog. [Model definitions, parameters and measurement conventions](dc-models.md) cover potentiometers, rheostats, LDR/NTC/PTC resistors, Zener/Schottky diodes, bridges, NPN/PNP, N/P MOSFETs, N/P JFETs and current sources. Load the potentiometer–transistor example to control an LED by changing the wiper position in Draw and restarting Simulation. Multi-terminal rows expand to show every terminal current.

## Optional Python and GPIO

Choose **Circuit and Python** to open the editor, file controls and program examples. Code is saved with the project and opening a file never executes it automatically. Changes during a run apply on the next Run. Python runs in a separate interpreter with your user permissions, **not a security sandbox**; execute only trusted code. Stop forcibly terminates the worker and resets the session, so Python `finally` blocks are not guaranteed to run.

| Interface | Included support |
| --- | --- |
| Standard Python | Python 3.12 standard library, loops, functions and threads |
| GPIO Zero 2.0.1 | Digital inputs/outputs, LED, Button, PWMLED and events through the PiWire factory |
| RPi.GPIO adapter | BCM/BOARD numbering, input/output, cleanup, callbacks, edge waits and PWM duty cycle |

The traffic-light example uses BCM 17/27/22 for LEDs and BCM 23 for its button. The drawing labels physical header pins. Functional I²C/SPI/UART device adapters are included; see [device/API contracts](simulation-completion.md#functional-buses). Arbitrary Pi OS compatibility, general `/dev` emulation, contact bounce and real-time guarantees are not provided.

## Accuracy and limits

ngspice recalculates a DC operating point after changes. Time domain now covers capacitor/inductor transients, motor/relay dynamics and native logic state with plots and a shared measurement cursor. It runs separately from Python; CPU execution and concurrent code/transient scheduling are not modeled. PWM is an **averaged voltage**, not a pulse train, so nonlinear loads can behave differently from real hardware.

GPIO drivers use a 3.3 V source and 50 Ω series resistance; pulls use 50 kΩ. Pi rails use 0.05 Ω series resistance; batteries use their configured internal resistance. Numerical leakage resistors stabilize nodes. Basic warnings use illustrative thresholds: LED current above 20 mA or reverse voltage below −5 V, resistor power above 0.25 W, GPIO output current above 16 mA, and lamp power above 105% of its rating. These are simplified models rather than manufacturer-certified board/component limits.

## Validation and packaging

`node Source/test.cjs` and `node Source/simulation/tests/topology.cjs` validate editor compatibility, model transport and preflight checks. The Python suite includes independent references for the lamp, voltage divider, meter polarity, every supported contact type, separate floating circuits, invalid inputs, timeouts, missing solver data, worker-free DC sessions and restart after failure.

```sh
python3 Source/simulation/stage_runtime.py
node Source/test.cjs
node Source/simulation/tests/topology.cjs
# Use the staged Python for the current platform:
PIWIRE_REQUIRE_NGSPICE=1 Source/simulation/runtime/linux-x86_64/python/bin/python3 -m unittest discover -s Source/simulation/tests -v
python3 Source/simulation/check_bundle.py Source/simulation
python3 Source/mcp/check_bundle.py Source/mcp
```

The packaged Electron test exercises the real engine through the desktop, captures screenshots and checks switch mouse/keyboard interaction, model blocking, overloads, failed-value cleanup, Stop/Reset and recovery before the existing GPIO/MCP integration checks.

Builds pin/checksum Python and ngspice sources and retain notices/source archives. Installation packages contain the runtime: Windows EXE, Linux DEB/AppImage and a universal macOS DMG. Source builds require the development toolchain. Platform signing/notarization remains unchanged from previous versions.

## Time domain, loads, logic and functional buses

Use the execution selector for DC, Python or Time domain. The RC, motor, counter, temperature/OLED and ADC examples ship with the application. [Full instructions, electrical equations, virtual rails, functional device commands and scheduling limits](simulation-completion.md).

Compare up to eight measured curves, export full-precision CSV and change environmental inputs during DC/Python runs. [Measurement and live-input workflow](simulation-workflow.md).
