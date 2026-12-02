# Additional DC models (milestone 3a)

This increment adds fifteen models to the existing fifteen supported templates. It is the first part of milestone 3, not completion of the whole remaining catalog. Models run offline through bundled ngspice in both the editor and MCP. Unsupported devices still block calculation.

## Use and measurements

Load **Potentiometer–transistor example**, or open `Beispiel-Transistor.piwire`. It uses a 5 V battery, 10 kΩ potentiometer, 10 kΩ base resistor, generic NPN, 330 Ω LED resistor and LED. The wiper starts at 75%. Return to Draw, edit the wiper position, apply and restart. At 100% the wiper is at terminal 2 and the LED switches off. Values are static inputs per simulation run; there is no real-time slider or temperature animation.

Expand multi-terminal measurement rows to see each terminal's voltage and current. Currents are positive **into** each terminal. Total device power is `sum(V_terminal × I_terminal)`, with positive power absorbed and negative power supplied. The headline values are:

| Device | Voltage | Current |
| --- | --- | --- |
| Potentiometer | Terminal 1 minus terminal 2 | Into terminal 1 |
| BJT | Collector minus emitter | Into collector |
| MOSFET/JFET | Drain minus source | Into drain |
| Bridge | Output + minus output − | Into output + (negative while delivering current) |
| Other two-terminal devices | Terminal 1 minus terminal 2 | Into terminal 1 |

For multi-terminal devices, the headline voltage times headline current need not equal total device power. These conventions also apply to MCP renders and structured measurements. Terminal voltages in floating circuits use the automatic reference shown by the app.

## Model definitions

| Templates | Model and effective inputs |
| --- | --- |
| `pot` | Total resistance from value; position 0–100% sets R(1,W)=R×position/100 and R(W,2)=R×(1−position/100). Each segment has a minimum 0.001 Ω contact resistance for stable end stops. Loading the wiper changes the divider voltage. |
| `rheostat` | Effective two-terminal resistance directly from value. |
| `ldr` | Value is R at 100 lx; R=min(darkResistance, R100×(100/max(lux,1e−12))^gamma). Defaults: 100 lx, gamma 0.7, dark resistance 10 MΩ. The cap applies at every illumination. This is a generic power-law approximation. |
| `ntc` | Value is R25; R=R25×exp(beta×(1/(T+273.15)−1/298.15)). Defaults: 25 °C and beta 3950 K. T must exceed absolute zero; out-of-range effective resistance is rejected. |
| `ptc` | Value is R25; R=R25×(1+alpha×(T−25)). Defaults: 25 °C and alpha 0.00385/K. This is a generic linear positive-temperature-coefficient resistor, not a switching ceramic PTC. Nonpositive effective resistance is rejected. |
| `zener` | Value sets positive breakdown voltage. Generic ngspice diode: Is=2.52 nA, N=1.75, Rs=2 Ω, BV=value, IBV=1 mA. Forward conduction also works. |
| `schottky` | Generic diode: Is=100 nA, N=1.05, Rs=1 Ω. Type label is informational. |
| `bridge` | Four generic silicon diodes (Is=2.52 nA, N=1.75, Rs=2 Ω), in catalog order AC1, AC2, +, −. Both DC input polarities rectify. No time-varying input is implied. |
| `npn`, `pnp` | ngspice bipolar model, Is=10 fA, forward beta from **DC current gain** (default 100), Early voltage 100 V. Catalog order B, C, E maps to ngspice C, B, E. |
| `mosfet`, `pmosfet` | Enhancement-mode level-1 NMOS/PMOS, threshold magnitude default 2 V, KP default 0.02 A/V², lambda=0.01/V, W=L=1 µm, bulk tied to source. Includes intrinsic body junction behavior. Catalog order G, D, S maps to D, G, S, S. |
| `njfet`, `pjfet` | Depletion-mode NJF/PJF, pinch-off magnitude default 2 V, beta default 0.001 A/V², lambda=0.01/V. ngspice level-1 VTO uses the negative magnitude for both channel types. Catalog order G, D, S maps to D, G, S. |
| `currentSource` | Value is current in A, mA, µA, etc. Positive setting drives internally from − to +, delivering into the external load. This is an ideal source without compliance limit; use a finite load path. |

All UI parameters have finite numeric ranges, independently checked by the engine. Resistance models reject effective resistance outside 1e−9–1e12 Ω. Semiconductor value labels such as BC547 or BAT54 **do not select manufacturer-specific characteristics**. No vendor model library has been imported. The intrinsic device/model syntax follows the [ngspice model documentation](https://ngspice.sourceforge.io/modelparams.html) and [ngspice user manual](https://ngspice.sourceforge.io/docs/ngspice-manual.pdf).

The new models are catalog-specific; custom two-terminal model selection remains compatible with its existing list. They do not model self-heating, manufacturing spread, detailed protection/rating limits, switching times or device destruction. Existing illustrative LED/resistor/GPIO warnings remain; there are no new manufacturer-specific transistor overload guarantees.

## Validation and remaining work

Regression circuits cover loaded/unloaded potentiometers and end stops, temperature/light trends, Zener breakdown, Schottky drop, both bridge polarities, NPN/PNP gain and current conservation, MOSFET threshold/body junctions, JFET depletion behavior, current-source direction, total power balance, invalid parameters, editor/engine schema parity and the actual editor example. Existing simulation/lifecycle tests continue to run. Packaged editor tests exercise parameter editing, LED response, terminal detail display and screenshots; packaged MCP checks create and simulate the same example.

Next parts of milestone 3 need a time-domain engine contract, simulation clock and plots before capacitor/inductor transients, followed by relay/motor state, sequential logic and concrete I²C/SPI/UART devices. Independent relay drawings must not be linked by matching names. Generic analog/logic models and remaining diode/light-output variants require their own explicit electrical contracts and comparison circuits. These devices remain blocked until implemented and tested.
