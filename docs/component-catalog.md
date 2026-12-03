# Component catalog

PiWire contains **96 drawing templates**, grouped into ten categories. 87 templates have electrical models and 8 have functional bus models. The custom template requires an assigned two-terminal model. [Contracts, time-domain behavior and limits](simulation-completion.md).

## Scope and standard references

This milestone covers electronics and Raspberry Pi circuits. It does not claim complete coverage of IEC 60617 or verified compliance with individual normative symbol entries. Every template records its category, terminal roles, property schema, current simulation model and standard-reference status. Exact references remain explicitly unverified rather than being inferred from appearance. The [IEC 60617 database](https://webstore.iec.ch/en/publication/2723) is the authoritative reference for a later symbol-by-symbol standards audit. Functional module blocks represent connections, not PCB footprints or physical package pin numbering.

## Using the catalog

Filter by category or search by name, type identifier or terminal label. English and German component names are searchable in either interface language. The inspector identifies the current model support and the meaning/unit of the value field. Additional numeric properties have validated ranges and are saved with the drawing. Active parameters, including lamp power, source resistance/current limit and initial capacitor voltage, affect the applicable calculation. Initial storage conditions apply to time-domain runs with explicit initialization. See the model contract for the selected mode.

## Inventory

Terminal keys in project files are zero-based indices in the order listed below, except Raspberry Pi physical header numbers and the existing ground/junction key `0`. Existing template keys and terminal positions are unchanged.

### Boards and modules

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `pi` | Raspberry Pi | Selected physical header pins | Electrical (DC / time domain) |
| `i2c` | I²C module | VCC, GND, SDA, SCL | Functional Python bus |
| `spi` | SPI module | VCC, GND, MOSI, MISO, SCLK, CS | Functional Python bus |
| `sensor` | Sensor | VCC, GND, OUT | Electrical (DC / time domain) |
| `adc` | ADC module (MCP3008) | VDD, VREF, AGND, CLK, DOUT, DIN, /CS, DGND, CH0, CH1, CH2, CH3, CH4, CH5, CH6, CH7 | Functional Python bus |
| `dac` | DAC module (MCP4725) | VCC, GND, SDA, SCL, OUT, A0 | Functional Python bus |
| `tempSensor` | Temperature sensor (TMP102) | VCC, GND, SDA, SCL, ALERT, ADD0 | Functional Python bus |
| `lightSensor` | Light sensor (BH1750) | VCC, GND, SDA, SCL, ADDR | Functional Python bus |
| `oled` | OLED module (SSD1306 I²C) | VCC, GND, SDA, SCL | Functional Python bus |
| `hbridge` | H-bridge module (TB6612FNG) | VM, VCC, GND, STBY, AIN1, AIN2, PWMA, AO1, AO2, BIN1, BIN2, PWMB, BO1, BO2 | Electrical (DC / time domain) |
| `uart` | UART module | VCC, GND, TX, RX | Functional Python bus |

### Passive components

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `resistor` | Resistor | 1, 2 | Electrical (DC / time domain) |
| `capacitor` | Capacitor | 1, 2 | Electrical (DC / time domain) |
| `elco` | Electrolytic capacitor | +, − | Electrical (DC / time domain) |
| `pot` | Potentiometer | 1, 2, W | Electrical (DC / time domain) |
| `inductor` | Inductor | 1, 2 | Electrical (DC / time domain) |
| `transformer` | Transformer | P1, P2, S1, S2 | Electrical (DC / time domain) |
| `rheostat` | Variable resistor | 1, W | Electrical (DC / time domain) |
| `ldr` | Photoresistor (LDR) | 1, 2 | Electrical (DC / time domain) |
| `ntc` | NTC thermistor | 1, 2 | Electrical (DC / time domain) |
| `ptc` | PTC thermistor | 1, 2 | Electrical (DC / time domain) |
| `varistor` | Varistor | 1, 2 | Electrical (DC / time domain) |
| `variableCapacitor` | Variable capacitor | 1, 2 | Electrical (DC / time domain) |
| `variableInductor` | Variable inductor | 1, 2 | Electrical (DC / time domain) |

### Semiconductors

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `led` | LED | A, K | Electrical (DC / time domain) |
| `diode` | Diode | A, K | Electrical (DC / time domain) |
| `npn` | NPN transistor | B, C, E | Electrical (DC / time domain) |
| `mosfet` | N-channel MOSFET | G, D, S | Electrical (DC / time domain) |
| `zener` | Zener diode | A, K | Electrical (DC / time domain) |
| `schottky` | Schottky diode | A, K | Electrical (DC / time domain) |
| `photodiode` | Photodiode | A, K | Electrical (DC / time domain) |
| `varicap` | Varactor diode | A, K | Electrical (DC / time domain) |
| `bridge` | Bridge rectifier | AC1, AC2, +, − | Electrical (DC / time domain) |
| `pnp` | PNP transistor | B, C, E | Electrical (DC / time domain) |
| `pmosfet` | P-channel MOSFET | G, D, S | Electrical (DC / time domain) |
| `njfet` | N-channel JFET | G, D, S | Electrical (DC / time domain) |
| `pjfet` | P-channel JFET | G, D, S | Electrical (DC / time domain) |
| `phototransistor` | Phototransistor | C, E | Electrical (DC / time domain) |
| `thyristor` | Thyristor (SCR) | A, K, G | Electrical (DC / time domain) |
| `triac` | Triac | MT1, MT2, G | Electrical (DC / time domain) |

### Switches and relays

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `switch` | Switch | 1, 2 | Electrical (DC / time domain) |
| `button` | Push button | 1, 2 | Electrical (DC / time domain) |
| `relay` | Relay | A1, A2, COM, NO, NC | Electrical (DC / time domain) |
| `changeover` | Changeover switch | COM, NO, NC | Electrical (DC / time domain) |
| `closedSwitch` | Normally closed contact | 1, 2 | Electrical (DC / time domain) |
| `closedButton` | Normally closed pushbutton | 1, 2 | Electrical (DC / time domain) |
| `dpst` | Double-pole switch (DPST) | 1, 2, 3, 4 | Electrical (DC / time domain) |
| `dpdt` | Double-pole changeover (DPDT) | COM1, NO1, NC1, COM2, NO2, NC2 | Electrical (DC / time domain) |
| `relayCoil` | Relay coil | A1, A2 | Electrical (DC / time domain) |
| `relayContact` | Relay contact (NO) | COM, NO | Electrical (DC / time domain) |
| `relayNC` | Relay contact (NC) | COM, NC | Electrical (DC / time domain) |
| `relayChangeover` | Relay changeover contact | COM, NO, NC | Electrical (DC / time domain) |

### Sources and connections

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `battery` | Battery | +, − | Electrical (DC / time domain) |
| `supply` | DC power supply | +, − | Electrical (DC / time domain) |
| `ground` | Ground | GND | Electrical (DC / time domain) |
| `junction` | Junction | 1 | Electrical (DC / time domain) |
| `fuse` | Fuse | 1, 2 | Electrical (DC / time domain) |
| `connector` | Connector | 1, 2, 3, 4 | Electrical (DC / time domain) |
| `acSupply` | AC voltage source | +, − | Electrical (DC / time domain) |
| `currentSource` | DC current source | +, − | Electrical (DC / time domain) |
| `pulseSource` | Pulse voltage source | +, − | Electrical (DC / time domain) |
| `vcvs` | Voltage-controlled voltage source | OUT+, OUT−, CTRL+, CTRL− | Electrical (DC / time domain) |
| `vccs` | Voltage-controlled current source | OUT+, OUT−, CTRL+, CTRL− | Electrical (DC / time domain) |
| `ccvs` | Current-controlled voltage source | OUT+, OUT−, CTRL+, CTRL− | Electrical (DC / time domain) |
| `cccs` | Current-controlled current source | OUT+, OUT−, CTRL+, CTRL− | Electrical (DC / time domain) |

### Analog functions

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `opamp` | Operational amplifier | +, −, OUT | Electrical (DC / time domain) |
| `opampPowered` | Op amp with power pins | IN+, IN−, OUT, V+, V− | Electrical (DC / time domain) |
| `comparator` | Comparator | IN+, IN−, OUT, V+, V− | Electrical (DC / time domain) |
| `regulator` | Voltage regulator | IN, GND, OUT | Electrical (DC / time domain) |

### Digital logic

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `and` | AND gate | A, B, Y | Electrical (DC / time domain) |
| `or` | OR gate | A, B, Y | Electrical (DC / time domain) |
| `not` | NOT gate | A, Y | Electrical (DC / time domain) |
| `nand` | NAND gate | A, B, Y | Electrical (DC / time domain) |
| `nor` | NOR gate | A, B, Y | Electrical (DC / time domain) |
| `xor` | XOR gate | A, B, Y | Electrical (DC / time domain) |
| `xnor` | XNOR gate | A, B, Y | Electrical (DC / time domain) |
| `schmitt` | Schmitt-trigger inverter | A, Y | Electrical (DC / time domain) |
| `tristate` | Tri-state buffer | A, EN, Y | Electrical (DC / time domain) |
| `dff` | D flip-flop | D, CLK, Q, /Q | Electrical (DC / time domain) |
| `jkff` | JK flip-flop | J, K, CLK, Q, /Q | Electrical (DC / time domain) |
| `srLatch` | SR latch | S, R, Q, /Q | Electrical (DC / time domain) |
| `counter` | 4-bit counter | CLK, RESET, Q0, Q1, Q2, Q3 | Electrical (DC / time domain) |
| `mux` | 2:1 multiplexer | D0, D1, SEL, Y | Electrical (DC / time domain) |
| `demux` | 1:2 demultiplexer | D, SEL, Y0, Y1 | Electrical (DC / time domain) |
| `decoder` | 2:4 decoder | A0, A1, Y0, Y1, Y2, Y3 | Electrical (DC / time domain) |
| `clock` | Clock generator | OUT, GND | Electrical (DC / time domain) |

### Indicators and actuators

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `lamp` | Lamp | 1, 2 | Electrical (DC / time domain) |
| `motor` | DC motor | +, − | Electrical (DC / time domain) |
| `servo` | Servo | VCC, GND, PWM | Electrical (DC / time domain) |
| `buzzer` | Buzzer | +, − | Electrical (DC / time domain) |
| `rgbLed` | RGB LED (common cathode) | R, G, B, K | Electrical (DC / time domain) |
| `sevenSegment` | Seven-segment display (CC) | a, b, c, d, e, f, g, dp, K | Electrical (DC / time domain) |
| `speaker` | Loudspeaker | +, − | Electrical (DC / time domain) |

### Measurement

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `voltmeter` | Voltmeter | +, − | Electrical (DC / time domain) |
| `ammeter` | Ammeter | +, − | Electrical (DC / time domain) |

### Custom symbols

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `custom` | Custom component | 1, 2 | Selectable two-terminal model |

## Compatibility

Projects remain version 2. New `parameters` objects are optional, accept only documented finite numeric fields within their ranges and survive save/load, duplication, undo/redo and MCP edits. New templates require this catalog version to open; previous PiWire versions do not recognize their kind identifiers. Legacy three-pin op amps remain unchanged. The separate `opampPowered` template adds IN+, IN−, OUT, V+ and V− without reordering old project connections. Separate relay contacts have independently interactive contact models; assigning the same name does not electrically link a contact to a coil. The combined relay model provides coil-controlled contacts. Existing custom symbols and simulation model selection remain supported.

## Module references

Named devices are functional connection templates. VCC/GND/OUT may normalize device names such as VDD/VSS/VOUT. Module headers differ by board manufacturer, so the template is not a physical wiring-position guide.

- [Microchip MCP3008](https://www.microchip.com/en-us/product/MCP3008): eight analog inputs and SPI.
- [Microchip MCP4725 data sheet](https://ww1.microchip.com/downloads/en/DeviceDoc/MCP4725-Data-Sheet-20002039E.pdf): DAC, I²C and address input.
- [TI TMP102 data sheet](https://www.ti.com/lit/ds/symlink/tmp102.pdf): I²C, ALERT and address input.
- [Toshiba TB6612FNG](https://toshiba.semicon-storage.com/eu/semiconductor/product/motor-driver-ics/brushed-dc-motor-driver-ics/detail.TB6612FNG.html): dual bridge; repeated package supply/output pins are represented as module connections.
- BH1750 and SSD1306 are simplified breakout-module interfaces, not complete IC package symbols.

## Validation

`node Source/test.cjs` includes the catalog tests. A frozen legacy fixture checks all existing template terminal labels, keys and positions. The suite also checks new rotations/bounds, export, property validation/persistence, atomic MCP edits and unchanged model coverage. `Source/tests/catalog-ui.js` exercises palette insertion, category/search behavior, empty search, property editing, invalid values, undo/redo, duplication, German/English and every inspector. The packaged Electron test runs these checks before the existing Python/GPIO integration tests.

## Next milestones

1. Catalog milestone: 96 templates, categories, properties and explicit model coverage.
2. Simulation hardening: complete-model preflight, Pi-free battery/switch/lamp workflow, lamp model, isolated voltage references and failure-state cleanup.
3. Model coverage complete within this catalog: electrical/time-domain models, stateful loads, logic and eight functional bus devices. See [contracts and limits](simulation-completion.md).
4. Measurement comparison, CSV export and ephemeral live environment inputs: [workflow](simulation-workflow.md). Net labels, bus routing, hierarchical schematics and automatic relay assembly linkage are separate editor work.

An unassigned custom symbol still blocks calculation. Functional bus support is distinct from serial waveform simulation. The desktop and MCP never calculate a partial circuit while silently omitting these parts.
