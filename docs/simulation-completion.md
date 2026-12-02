# Remaining milestone 3 work

This branch continues milestone 3a on top of `feat/additional-dc-models`. It is an implementation checkpoint, not a claim that the remaining catalog is complete. No release is published by this work.

## Native time-domain foundation (implemented, integration validation pending)

- Native ngspice transient analysis, independent of Python program execution.
- Capacitors/electrolytics/variable capacitors, inductors/variable inductors, coupled transformer windings, sinusoidal RMS and pulse sources, dependent sources and multi-pole contacts.
- Stored initial conditions or a settled operating point, configurable duration/samples and initial contact states.
- Time/voltage/current/power plot with cursor; inspecting a sample updates every component's measurements from that same solver frame.
- Desktop/native bridges and MCP `simulation_transient` / `simulation_trace_point` use the same engine, also for shared live documents.
- Finite runs return completed/inactive state. Reset/Stop discard the trace. An invalid replacement calculation discards the previous circuit first.
- Bounds: 1 ns–1000 s, 2–2001 displayed samples, up to 8 trace components, 10000 source cycles, 500000 raw scalar values, 32 MiB raw output and 15 s solver deadline. Native transport allows 30 s to include result parsing and sampling. The first stored native point can be slightly later than t=0; its actual time is retained.

The original DC/Python mode is separate. A capacitor is open at DC equilibrium; an inductor includes winding resistance. Python is not executed during a finite transient run. Contact initial states can be chosen before a run. Step-through GPIO programs and true concurrent code/time-domain co-simulation require a separate scheduling contract; the UI must not imply it is already present.

## Remaining implementation groups

- Analog and light devices: varistor, photodiode, varactor, phototransistor, SCR/triac, op amps, comparator, regulator and generic sensor.
- Stateful loads: relay assembly/coil/independent contacts, fuse, motor, servo, buzzer/speaker, RGB LED and seven-segment display. Independent relay drawings must not be joined by matching names.
- Logic: combinational gates and routing, Schmitt trigger, tri-state output, D/JK flip-flops, SR latch, four-bit counter and clock. Define thresholds, output rails, initialization and invalid states explicitly.
- Modules: powered/wired I²C/SPI/UART adapters and explicit MCP3008, MCP4725, TMP102, BH1750, SSD1306 and TB6612 contracts. Generic modules require a documented functional behavior; do not infer unspecified vendor hardware from labels.
- Inventory must distinguish electrical models, functional protocol models and any remaining unsupported templates. Unsupported parts must continue to block calculation.

## Verification

The current 58 Python/ngspice tests include analytical RC/RL comparisons, stored-energy discharge, operating-point initialization, sinusoidal amplitude, pulse duty, isolated transformer secondary, all four dependent sources, both contact poles, host cursor/cleanup/restart and editor/backend schema parity. The packaged MCP smoke test calculates and scrubs an RC trace. The packaged editor test checks the actual plot, cursor readings, reset and return to DC.

Relevant ngspice primary references: [manual](https://ngspice.sourceforge.io/docs/ngspice-manual.pdf), [native models](https://ngspice.sourceforge.io/modelparams.html). Device-specific protocol implementation must be checked against the manufacturer's data sheet before being marked supported.
