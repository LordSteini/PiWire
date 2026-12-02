# Component catalog

PiWire contains **96 drawing templates**, grouped into ten categories. Thirty templates currently have built-in DC simulation support; custom two-terminal symbols can select an existing model. Fifteen additional templates now have generic DC models; time-dependent devices and modules remain explicitly unsupported.

## Scope and standard references

This milestone covers electronics and Raspberry Pi circuits. It does not claim complete coverage of IEC 60617 or verified compliance with individual normative symbol entries. Every template records its category, terminal roles, property schema, current simulation model and standard-reference status. Exact references remain explicitly unverified rather than being inferred from appearance. The [IEC 60617 database](https://webstore.iec.ch/en/publication/2723) is the authoritative reference for a later symbol-by-symbol standards audit. Functional module blocks represent connections, not PCB footprints or physical package pin numbering.

## Using the catalog

Filter by category or search by name, type identifier or terminal label. English and German component names are searchable in either interface language. The inspector identifies the current model support and the meaning/unit of the value field. Additional numeric properties have validated ranges and are saved with the drawing. **Lamp rated power, wiper position, thermistor/light inputs and transistor parameters affect their DC models.** Other additional properties, including source current limit and initial capacitor voltage, remain drawing data only. The inspector identifies such stored-only values.

## Inventory

Terminal keys in project files are zero-based indices in the order listed below, except Raspberry Pi physical header numbers and the existing ground/junction key `0`. Existing template keys and terminal positions are unchanged.

### Boards and modules

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `pi` | Raspberry Pi | Selected physical header pins | Built-in DC |
| `i2c` | I²C module | VCC, GND, SDA, SCL | Drawing only |
| `spi` | SPI module | VCC, GND, MOSI, MISO, SCLK, CS | Drawing only |
| `sensor` | Sensor | VCC, GND, OUT | Drawing only |
| `adc` | ADC module (MCP3008) | VDD, VREF, AGND, CLK, DOUT, DIN, /CS, DGND, CH0, CH1, CH2, CH3, CH4, CH5, CH6, CH7 | Drawing only |
| `dac` | DAC module (MCP4725) | VCC, GND, SDA, SCL, OUT, A0 | Drawing only |
| `tempSensor` | Temperature sensor (TMP102) | VCC, GND, SDA, SCL, ALERT, ADD0 | Drawing only |
| `lightSensor` | Light sensor (BH1750) | VCC, GND, SDA, SCL, ADDR | Drawing only |
| `oled` | OLED module (SSD1306 I²C) | VCC, GND, SDA, SCL | Drawing only |
| `hbridge` | H-bridge module (TB6612FNG) | VM, VCC, GND, STBY, AIN1, AIN2, PWMA, AO1, AO2, BIN1, BIN2, PWMB, BO1, BO2 | Drawing only |
| `uart` | UART module | VCC, GND, TX, RX | Drawing only |

### Passive components

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `resistor` | Resistor | 1, 2 | Built-in DC |
| `capacitor` | Capacitor | 1, 2 | Drawing only |
| `elco` | Electrolytic capacitor | +, − | Drawing only |
| `pot` | Potentiometer | 1, 2, W | Generic DC |
| `inductor` | Inductor | 1, 2 | Drawing only |
| `transformer` | Transformer | P1, P2, S1, S2 | Drawing only |
| `rheostat` | Variable resistor | 1, W | Generic DC |
| `ldr` | Photoresistor (LDR) | 1, 2 | Generic DC |
| `ntc` | NTC thermistor | 1, 2 | Generic DC |
| `ptc` | PTC thermistor | 1, 2 | Generic DC |
| `varistor` | Varistor | 1, 2 | Drawing only |
| `variableCapacitor` | Variable capacitor | 1, 2 | Drawing only |
| `variableInductor` | Variable inductor | 1, 2 | Drawing only |

### Semiconductors

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `led` | LED | A, K | Built-in DC |
| `diode` | Diode | A, K | Built-in DC |
| `npn` | NPN transistor | B, C, E | Generic DC |
| `mosfet` | N-channel MOSFET | G, D, S | Generic DC |
| `zener` | Zener diode | A, K | Generic DC |
| `schottky` | Schottky diode | A, K | Generic DC |
| `photodiode` | Photodiode | A, K | Drawing only |
| `varicap` | Varactor diode | A, K | Drawing only |
| `bridge` | Bridge rectifier | AC1, AC2, +, − | Generic DC |
| `pnp` | PNP transistor | B, C, E | Generic DC |
| `pmosfet` | P-channel MOSFET | G, D, S | Generic DC |
| `njfet` | N-channel JFET | G, D, S | Generic DC |
| `pjfet` | P-channel JFET | G, D, S | Generic DC |
| `phototransistor` | Phototransistor | C, E | Drawing only |
| `thyristor` | Thyristor (SCR) | A, K, G | Drawing only |
| `triac` | Triac | MT1, MT2, G | Drawing only |

### Switches and relays

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `switch` | Switch | 1, 2 | Built-in DC |
| `button` | Push button | 1, 2 | Built-in DC |
| `relay` | Relay | A1, A2, COM, NO, NC | Drawing only |
| `changeover` | Changeover switch | COM, NO, NC | Built-in DC |
| `closedSwitch` | Normally closed contact | 1, 2 | Built-in DC |
| `closedButton` | Normally closed pushbutton | 1, 2 | Drawing only |
| `dpst` | Double-pole switch (DPST) | 1, 2, 3, 4 | Drawing only |
| `dpdt` | Double-pole changeover (DPDT) | COM1, NO1, NC1, COM2, NO2, NC2 | Drawing only |
| `relayCoil` | Relay coil | A1, A2 | Drawing only |
| `relayContact` | Relay contact (NO) | COM, NO | Drawing only |
| `relayNC` | Relay contact (NC) | COM, NC | Drawing only |
| `relayChangeover` | Relay changeover contact | COM, NO, NC | Drawing only |

### Sources and connections

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `battery` | Battery | +, − | Built-in DC |
| `supply` | DC power supply | +, − | Built-in DC |
| `ground` | Ground | GND | Built-in DC |
| `junction` | Junction | 1 | Built-in DC |
| `fuse` | Fuse | 1, 2 | Drawing only |
| `connector` | Connector | 1, 2, 3, 4 | Drawing only |
| `acSupply` | AC voltage source | +, − | Drawing only |
| `currentSource` | DC current source | +, − | Generic DC |
| `pulseSource` | Pulse voltage source | +, − | Drawing only |
| `vcvs` | Voltage-controlled voltage source | OUT+, OUT−, CTRL+, CTRL− | Drawing only |
| `vccs` | Voltage-controlled current source | OUT+, OUT−, CTRL+, CTRL− | Drawing only |
| `ccvs` | Current-controlled voltage source | OUT+, OUT−, CTRL+, CTRL− | Drawing only |
| `cccs` | Current-controlled current source | OUT+, OUT−, CTRL+, CTRL− | Drawing only |

### Analog functions

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `opamp` | Operational amplifier | +, −, OUT | Drawing only |
| `opampPowered` | Op amp with power pins | IN+, IN−, OUT, V+, V− | Drawing only |
| `comparator` | Comparator | IN+, IN−, OUT, V+, V− | Drawing only |
| `regulator` | Voltage regulator | IN, GND, OUT | Drawing only |

### Digital logic

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `and` | AND gate | A, B, Y | Drawing only |
| `or` | OR gate | A, B, Y | Drawing only |
| `not` | NOT gate | A, Y | Drawing only |
| `nand` | NAND gate | A, B, Y | Drawing only |
| `nor` | NOR gate | A, B, Y | Drawing only |
| `xor` | XOR gate | A, B, Y | Drawing only |
| `xnor` | XNOR gate | A, B, Y | Drawing only |
| `schmitt` | Schmitt-trigger inverter | A, Y | Drawing only |
| `tristate` | Tri-state buffer | A, EN, Y | Drawing only |
| `dff` | D flip-flop | D, CLK, Q, /Q | Drawing only |
| `jkff` | JK flip-flop | J, K, CLK, Q, /Q | Drawing only |
| `srLatch` | SR latch | S, R, Q, /Q | Drawing only |
| `counter` | 4-bit counter | CLK, RESET, Q0, Q1, Q2, Q3 | Drawing only |
| `mux` | 2:1 multiplexer | D0, D1, SEL, Y | Drawing only |
| `demux` | 1:2 demultiplexer | D, SEL, Y0, Y1 | Drawing only |
| `decoder` | 2:4 decoder | A0, A1, Y0, Y1, Y2, Y3 | Drawing only |
| `clock` | Clock generator | OUT, GND | Drawing only |

### Indicators and actuators

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `lamp` | Lamp | 1, 2 | Built-in DC |
| `motor` | DC motor | +, − | Drawing only |
| `servo` | Servo | VCC, GND, PWM | Drawing only |
| `buzzer` | Buzzer | +, − | Drawing only |
| `rgbLed` | RGB LED (common cathode) | R, G, B, K | Drawing only |
| `sevenSegment` | Seven-segment display (CC) | a, b, c, d, e, f, g, dp, K | Drawing only |
| `speaker` | Loudspeaker | +, − | Drawing only |

### Measurement

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `voltmeter` | Voltmeter | +, − | Built-in DC |
| `ammeter` | Ammeter | +, − | Built-in DC |

### Custom symbols

| Kind | Template | Terminal order | Current simulation |
| --- | --- | --- | --- |
| `custom` | Custom component | 1, 2 | Selectable two-terminal model |

## Compatibility

Projects remain version 2. New `parameters` objects are optional, accept only documented finite numeric fields within their ranges and survive save/load, duplication, undo/redo and MCP edits. New templates require this catalog version to open; previous PiWire versions do not recognize their kind identifiers. Legacy three-pin op amps remain unchanged. The separate `opampPowered` template adds IN+, IN−, OUT, V+ and V− without reordering old project connections. Separate relay contacts are drawing elements; assigning the same name does not yet electrically link a contact to a coil. Existing custom symbols and simulation model selection remain supported.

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
3. Additional models: **3a generic DC devices implemented** (see [model definitions](dc-models.md)); next, time-domain simulation and plots, followed by stateful loads, logic and concrete peripheral protocols. These remaining stages are not included in 3a.
4. Improve plots and workflow. Net labels, bus routing, hierarchical schematics and automatic relay assembly linkage are separate editor work.

Do not treat a drawing-only component as an electrical model. Unsupported parts now block calculation. The desktop and MCP never calculate a partial circuit while silently omitting these parts.
