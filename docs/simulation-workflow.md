# Simulation workflow (milestone 4)

[Model contracts](simulation-completion.md) · [Simulation guide](simulation.md) · [MCP guide](mcp.md)

Milestone 4 improves measurement comparison, data export and interactive experiments on top of the complete catalog models. The finite native solver and functional bus device contracts remain unchanged. No release or merge is performed by this work.

## Compare measured curves

1. Load a Time domain circuit, such as RC charging. Choose the primary measured component.
2. Expand **Compare components (up to 8)** and select additional components. Run captures at most eight components in one native calculation.
3. Choose voltage, current, power or an available primary device quantity. Curves share the same quantity and unit; a component without that device quantity is omitted from the comparison. The color legend identifies components and gives the value at the cursor.
4. Click the plot or move the time slider. Focus the plot and use Left/Right for one sample, Home/End for the first/last sample. Every schematic reading follows that same time, including components not selected for plotting.

Measured components already present in the captured trace can be shown/hidden without recalculating. Adding a component that was not captured clears the old run and asks you to Run again. Duration, sample count, initial conditions, component selection and initial contact states are stored with the project. Changing the displayed quantity or cursor does not alter the circuit.

## CSV export

**Export measurements (CSV)** opens the native Save dialog on all desktop platforms. The file contains the actual sampled times and all captured components' voltage/current/power and supported numeric device quantities. It exports every measured column, including curves currently hidden from the comparison.

Headers include component names, stable IDs, quantity and unit. Electrical units are V, A and W; time is seconds. Values retain the numerical precision of the measured trace, independently of rounded labels on the schematic. Names are quoted/escaped and spreadsheet-formula prefixes are neutralized. The delimiter is a comma, rows use CRLF, and encoding is UTF-8. Choose that delimiter when importing into spreadsheet software. Stop/Reset clears the trace and disables further export. A new measurement is required after a project change. Export is bounded to 8 MB.

## Live inputs

Start a DC or Python run. **Live inputs** appears when the circuit contains an adjustable environmental input:

| Component | Live parameter |
| --- | --- |
| Potentiometer | Wiper position (%) |
| LDR, photodiode, phototransistor | Illuminance (lx) |
| NTC/PTC | Temperature (°C) |
| Generic analog sensor | Output voltage (V) |
| TMP102 | Temperature (°C) |
| BH1750 | Illuminance (lx) |

Enter a value and choose **Apply to run**. Existing electrical limits and effective-value checks still apply; an invalid value is rejected before replacing the current input. A valid input recalculates the operating point without restarting the Python worker. For example, a running GPIO Zero MCP3008 program observes a changed potentiometer voltage on its next ADC read. TMP102 and BH1750 keep their configured conversion intervals; changing temperature or light does not fabricate an immediate new conversion.

These changes affect the current simulation instance only. They do not change the drawing, project revision or saved initial parameters. Stop/Reset discards them, and a fresh run starts from the drawing's values. To persist a value, change it in Draw → Properties. Live environment input changes are available in DC/Python, not during a completed finite trace. This does not add concurrent Python/transient scheduling or serial bit timing.

## MCP

- `simulation_input`: target, part ID, parameter (`position`, `temperature`, `illuminance`, `outputVoltage`) and finite numeric value. Only the matching component/parameter combinations above are accepted. Returns the current simulation snapshot with `inputs`; requires an active DC/Python session.
- `simulation_trace_csv`: target. Returns `csv` and the project revision from a calculated finite trace, including after cursor movement. It does not write a file itself.

Both tools support workspace projects and explicitly shared live documents. They use the same host and export code as the desktop. Revoking the live document or stopping the run removes access to its measurements/inputs as before.

## Verification

The Python/ngspice tests include live divider changes and range rejection, restart defaults, sensor conversion latency, and a real Python ADC worker observing a changed input without restart. Shared export tests check exact sampled numbers, SI units, hostile labels and incomplete data. Packaged MCP checks exercise CSV after cursor movement and a live ADC input without changing the saved project revision. Packaged editor tests use actual native CSV saving, overlay curves, mouse/keyboard cursor control, live ADC and temperature programs, reset defaults and screenshots, alongside the full existing simulation suite.

## Integrated settings and recovery

The settings/project-recovery changes from `af6912f` are included in this branch. System appearance, startup selection, recovery, default wire color, selected/all/hidden readings, Python line wrapping and MCP edit/Python permissions remain available. Selected/hidden measurement settings also control the new numeric device labels. Restored drawings retain finite-analysis settings and measured-component choices. The new simulation tools respect the existing MCP edit and Python execution policies. A contrast-adjusted accent-colour picker is included; see [appearance and in-place updates](in-place-updates.md).
