# Simulation models and time domain (milestone 3)

All 95 predefined electrical drawing templates now have an explicit contract: **87 electrical models and 8 functional bus models**. The 96th template, a custom drawing, requires an assigned two-terminal model. The complete [inventory](component-catalog.md) lists every template and terminal. This is electronics/Raspberry Pi scope, not a claim to implement the entire IEC 60617 database. No release is published by this branch.

## Run an example

In Simulation choose a circuit example, then Load. Battery–switch–lamp and potentiometer–transistor use DC; RC charging, motor startup and clock/counter use Time domain; TMP102/OLED and MCP3008/potentiometer use Python. The same editable `.piwire` examples ship with the desktop application. Circuits without a Pi use the same solver.

Choose duration, sample count, measured component and explicit initial conditions or a settled operating point. Run calculates a finite trace. The plot offers voltage/current/power and applicable device quantities such as motor rpm, servo angle and counter value. Moving the cursor updates **all** component readings from the same native solver frame. Choose initial switch positions before Run. DC/Python sessions keep switches interactive until Stop. Stop and Reset discard measurements and traces.

## Electrical contracts

Existing [DC model definitions](dc-models.md) remain applicable. Parameters shown as active in Properties affect the calculation; names and type labels never select manufacturer models.

| Group | Implemented behavior and limits |
| --- | --- |
| Capacitors and inductors | Native ngspice C/L, explicit initial voltage/current or settled initialization; inductors include winding resistance. Electrolytic reverse polarity and capacitor voltage ratings produce illustrative warnings. |
| Transformer | Coupled primary/secondary inductors with ratio, coupling and winding resistance; electrically isolated secondary reference. No saturation or core loss model. |
| Sources and contacts | RMS sine, configurable pulse/clock, E/G/H/F dependent sources, both poles of DPST/DPDT and normally closed buttons. Battery internal resistance and supply current limit affect the circuit. |
| Optoelectronics | Photodiode current and phototransistor light response, varactor junction capacitance, bounded symmetric varistor power law. Illumination is a configured input. |
| SCR/triac | Generic gate-triggered, holding-current latching switch. No detailed gate quadrants, recovery or vendor ratings. |
| Analog functions | Finite-gain op amps/comparator with rail clipping and output resistance; regulator dropout/output resistance/quiescent current; generic powered sensor with configured analog voltage. Three-pin op amp uses explicit virtual rails (default ±15 V); powered variants use their supply terminals. No bandwidth, noise or thermal models. |
| Relay | RL coil and hysteretic pickup/dropout drive NO/NC contacts. Standalone coil and contact symbols are independent: matching names do not link them. Use the combined relay for coil-controlled contacts. |
| Fuse | DC resistance and overcurrent warning; transient integrates excess normalized I²t and latches open at its configured trip threshold. Reset starts a new fuse. No manufacturer time/current curve. |
| Motor | Armature resistance/inductance, back EMF, torque constant, inertia, friction and load torque; actual speed/rpm/torque readings. No commutation ripple or temperature model. |
| Servo | Filtered estimate of angle from averaged PWM, configured response time and initial angle. Not a pulse decoder or mechanical stall/load simulation. Invalid control levels are identified. |
| Outputs | Buzzer resistive activation, speaker RL impedance, three RGB diodes and eight seven-segment diodes with calculated illumination. No audio generation. Connector pins remain independent. |
| TB6612 functional bridge | Standby, directions, brake, averaged PWM, two resistive output stages, body diodes and supply consumption. No silicon switching/protection timing. |
| Logic | AND/OR/NOT/NAND/NOR/XOR/XNOR, routing/mux/demux/decoder, tri-state, Schmitt hysteresis, D/JK flip-flops, reset-dominant SR latch, four-bit rising-edge counter and clock. Configurable virtual rails (default 0/3.3 V), thresholds and output resistance. Native transient storage; DC state advances on settled external input edges. No specified gate propagation timing, setup/hold/metastability or package supply-current model. |

Power uses the passive sign convention. Per-terminal currents and summed power are available for multi-terminal models. Virtual supplies on logic and the three-pin op amp are intentional ideal modeling assumptions, shown in the UI. Electrical parameters are bounded and independently validated by the backend.

## Functional buses

Bus traffic uses Python APIs or MCP `simulation_bus`. It requires a Pi, correct physical bus-pin wiring, common ground, valid power, unique addresses/chip selects and unobstructed I²C lines. The models include representative electrical loading, I²C pull-ups and applicable analog outputs. They do **not** produce serial bit waveforms, emulate a Pi OS or run concurrently with a finite native trace. Transactions are bounded; unsupported modes/commands raise errors instead of silently succeeding.

| Device | Supported functional contract |
| --- | --- |
| Generic I²C | 256-byte auto-increment register memory; configurable address. |
| Generic SPI / UART | Powered SPI byte loopback / UART echo. These are deliberate generic contracts, not inferred vendor devices. |
| MCP3008 | Standard three-byte SPI conversion, eight single-ended inputs and differential pairs, 10-bit result from actual analog/reference voltages; modes 0/3 and supply-dependent maximum speed. GPIO Zero MCP3008 uses this adapter. |
| MCP4725 | Fast write, DAC/EEPROM commands, code and power-down readback, analog output, address pin and write-busy interval. EEPROM survives modeled power cycling **within the current session**, not a fresh simulation. |
| TMP102 | Signed normal/extended temperature registers, configuration and thresholds, conversion intervals, shutdown/one-shot, address pin and open-drain ALERT with polarity/fault/interrupt state. Temperature is configured; sample-valid status distinguishes startup from a real zero reading. Functional timing, not a complete silicon implementation. |
| BH1750 | Power/reset, continuous/one-shot high/low resolution, MTreg and address pin; conversion latency, scaled/quantized readings and one-shot power-down. Lux is configured. |
| SSD1306 | 128×64 RAM, page/horizontal/vertical addressing, control bytes, display enable/invert/all-on, contrast and orientation/start/offset/multiplex state. Common panel/charge-pump setup commands are accepted as configuration without analog modeling. Unsupported scrolling commands raise errors. The schematic and MCP render the framebuffer. |

Included Python interfaces: `smbus` / `smbus2.SMBus(1)`, byte/word/block operations and `i2c_msg` / `i2c_rdwr`; `spidev.SpiDev` on SPI0 CE0/CE1 (8-bit MSB-first, active-low CS); `serial.Serial` on UART0 aliases (8N1 without flow control). UART echo is immediate, not baud-timed. SMBus PEC, other hardware buses and arbitrary device libraries are outside these contracts. Standard Python, GPIO Zero and RPi.GPIO support remains available.

## Solver bounds and scheduling

DC/Python recalculates operating points, including averaged GPIO PWM. A DC capacitor is open at equilibrium. A configured clock generates cycles only in Time domain. The separate finite transient mode executes native `.tran` without a Python worker. Concurrent Python/time-domain scheduling, mid-trace contact editing and serial timing are future work.

Bounds: 1 ns–1000 s, 2–2001 displayed samples, up to 8 traced components through MCP (up to eight selected by the UI), 10000 source cycles, 500000 raw scalar values, 32 MiB raw output and a 15 s solver deadline. Transport allows 30 s for parsing/sampling too. The first native stored point may be slightly later than zero; its actual timestamp is retained. Large or stiff circuits can exceed these bounds and report an error. Solver failures and invalid replacement runs discard stale results.

## Verification

The milestone 3 Python/ngspice tests cover DC and native transient calculation of the complete default catalog, analytical RC/RL references, stored energy, transformer isolation, dependent sources, contacts, motor startup, relay hysteresis, fuse trip, semiconductor/analog and logic comparison circuits, bus frames, conversion timing and power/wiring failures. Real Python worker tests exercise smbus2, spidev, serial and GPIO Zero MCP3008. Editor/topology and MCP suites additionally check schema parity, save/load, actual plots/cursor, examples, display rendering and session cleanup. The release-verification workflow runs native runtimes on Linux, Windows and both Mac architectures and verifies EXE, DEB/AppImage and universal DMG packages without publishing a release.

## References

- [ngspice manual](https://ngspice.sourceforge.io/docs/ngspice-manual.pdf) and [native model parameters](https://ngspice.sourceforge.io/modelparams.html).
- [MCP3008 data sheet](https://ww1.microchip.com/downloads/en/DeviceDoc/21295d.pdf), [MCP4725 data sheet](https://ww1.microchip.com/downloads/en/DeviceDoc/MCP4725-Data-Sheet-20002039E.pdf).
- [TMP102 data sheet](https://www.ti.com/lit/ds/symlink/tmp102.pdf), [ROHM BH1750 data sheet](https://cdn.velleman.eu/downloads/29/infosheets/bh1750fvi-e_datasheet.pdf).
- [Solomon Systech SSD1306](https://www.solomon-systech.com/en/product/SSD1306), [Toshiba TB6612FNG data sheet](https://toshiba.semicon-storage.com/info/docget.jsp?did=10660&prodName=TB6612FNG).

[Milestone 4: measurement comparison, CSV and live inputs](simulation-workflow.md).
