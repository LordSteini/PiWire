(function(root){
'use strict';
const translate = text => root.piWireTranslate?.(text) ?? text;
const pins=['3V3','5V','GPIO2 · SDA','5V','GPIO3 · SCL','GND','GPIO4','GPIO14 · TX','GND','GPIO15 · RX','GPIO17','GPIO18 · PWM','GPIO27','GND','GPIO22','GPIO23','3V3','GPIO24','GPIO10 · MOSI','GND','GPIO9 · MISO','GPIO25','GPIO11 · SCLK','GPIO8 · CE0','GND','GPIO7 · CE1','GPIO0 · ID_SD','GPIO1 · ID_SC','GPIO5','GND','GPIO6','GPIO12 · PWM','GPIO13 · PWM','GND','GPIO19','GPIO16','GPIO26','GPIO20','GND','GPIO21'];
const catalog=[['pi','Raspberry Pi','40-Pin-Header',[]],['resistor','Widerstand','220 Ω',['1','2']],['led','LED','Rot',['A','K']],['lamp','Lampe','12 V',['1','2']],['switch','Schalter','',['1','2']],['button','Taster','',['1','2']],['capacitor','Kondensator','100 nF',['1','2']],['elco','Elko','100 µF',['+','−']],['diode','Diode','1N4148',['A','K']],['npn','Transistor NPN','BC547',['B','C','E']],['mosfet','MOSFET N','',['G','D','S']],['pot','Potentiometer','10 kΩ',['1','2','W']],['relay','Relais','',['A1','A2','COM','NO','NC']],['motor','DC-Motor','',['+','−']],['servo','Servo','',['VCC','GND','PWM']],['buzzer','Summer','',['+','−']],['battery','Batterie','3 V',['+','−']],['supply','DC-Netzteil','5 V',['+','−']],['ground','Masse','',['GND']],['junction','Verbindungsknoten','',['1']],['i2c','I²C-Modul','3,3 V',['VCC','GND','SDA','SCL']],['spi','SPI-Modul','3,3 V',['VCC','GND','MOSI','MISO','SCLK','CS']],['sensor','Sensor','',['VCC','GND','OUT']],['fuse','Sicherung','500 mA',['1','2']],['connector','Steckverbinder','',['1','2','3','4']],['inductor','Spule','10 mH',['1','2']],['transformer','Transformator','',['P1','P2','S1','S2']],['changeover','Wechselschalter','',['COM','NO','NC']],['closedSwitch','Öffnerkontakt','',['1','2']],['zener','Zenerdiode','5,1 V',['A','K']],['opamp','Operationsverstärker','',['+','−','OUT']],['voltmeter','Voltmeter','',['+','−']],['ammeter','Amperemeter','',['+','−']],['custom','Eigenes Bauteil','',['1','2']]].map(([kind,name,value,pins])=>({kind,name,value,pins}));
// Keep the catalog self-contained: the desktop, MCP and Quick Look share core.js.
const categories = [
  ['boards','Boards and modules'], ['passive','Passive components'],
  ['semiconductor','Semiconductors'], ['contacts','Switches and relays'],
  ['sources','Sources and connections'], ['analog','Analog functions'],
  ['logic','Digital logic'], ['output','Indicators and actuators'],
  ['measurement','Measurement'], ['custom','Custom symbols'],
].map(([id,name]) => ({id,name}));
const simulationModels = ['none','resistor','lamp','led','diode','switch','button','supply','voltmeter','ammeter'];
const categoryKinds = {
  boards:['pi','i2c','spi','sensor'],
  passive:['resistor','capacitor','elco','pot','inductor','transformer'],
  semiconductor:['diode','led','npn','mosfet','zener'],
  contacts:['switch','button','changeover','closedSwitch','relay'],
  sources:['battery','supply','ground','junction','connector','fuse'],
  analog:['opamp'], output:['lamp','motor','servo','buzzer'],
  measurement:['voltmeter','ammeter'], custom:['custom'],
};
// Positions use the same local coordinates as legacy symbols. Pin indices never change.
const twoPorts = [[-50,0,-1,0],[50,0,1,0]];
const transistorPorts = [[-50,0,-1,0],[20,-50,0,-1],[20,50,0,1]];
const additions = [
  ['rheostat','Variable resistor','1 kΩ',['1','W'],'passive','resistorArrow'],
  ['ldr','Photoresistor (LDR)','10 kΩ',['1','2'],'passive','ldr'],
  ['ntc','NTC thermistor','10 kΩ',['1','2'],'passive','thermistor'],
  ['ptc','PTC thermistor','1 kΩ',['1','2'],'passive','thermistor'],
  ['varistor','Varistor','14 V',['1','2'],'passive','varistor'],
  ['variableCapacitor','Variable capacitor','100 pF',['1','2'],'passive','variableCapacitor'],
  ['variableInductor','Variable inductor','10 µH',['1','2'],'passive','variableInductor'],
  ['schottky','Schottky diode','BAT54',['A','K'],'semiconductor','schottky'],
  ['photodiode','Photodiode','BPW34',['A','K'],'semiconductor','photodiode'],
  ['varicap','Varactor diode','BB112',['A','K'],'semiconductor','varicap'],
  ['bridge','Bridge rectifier','',['AC1','AC2','+','−'],'semiconductor','bridge',[[0,-50,0,-1],[0,50,0,1],[50,0,1,0],[-50,0,-1,0]]],
  ['pnp','PNP transistor','BC557',['B','C','E'],'semiconductor','pnp',transistorPorts],
  ['pmosfet','P-channel MOSFET','',['G','D','S'],'semiconductor','pmosfet',transistorPorts],
  ['njfet','N-channel JFET','',['G','D','S'],'semiconductor','njfet',transistorPorts],
  ['pjfet','P-channel JFET','',['G','D','S'],'semiconductor','pjfet',transistorPorts],
  ['phototransistor','Phototransistor','',['C','E'],'semiconductor','phototransistor',[[-20,-50,0,-1],[20,50,0,1]]],
  ['thyristor','Thyristor (SCR)','',['A','K','G'],'semiconductor','thyristor',[...twoPorts,[20,50,0,1]]],
  ['triac','Triac','',['MT1','MT2','G'],'semiconductor','triac',[...twoPorts,[20,50,0,1]]],
  ['acSupply','AC voltage source','5 V',['+','−'],'sources','acSupply'],
  ['currentSource','DC current source','10 mA',['+','−'],'sources','currentSource'],
  ['pulseSource','Pulse voltage source','3.3 V',['+','−'],'sources','pulseSource'],
  ['vcvs','Voltage-controlled voltage source','1 V/V',['OUT+','OUT−','CTRL+','CTRL−'],'sources','vcvs'],
  ['vccs','Voltage-controlled current source','1 mS',['OUT+','OUT−','CTRL+','CTRL−'],'sources','vccs'],
  ['ccvs','Current-controlled voltage source','1 Ω',['OUT+','OUT−','CTRL+','CTRL−'],'sources','ccvs'],
  ['cccs','Current-controlled current source','1 A/A',['OUT+','OUT−','CTRL+','CTRL−'],'sources','cccs'],
  ['closedButton','Normally closed pushbutton','',['1','2'],'contacts','closedButton'],
  ['dpst','Double-pole switch (DPST)','',['1','2','3','4'],'contacts','dpst',[[-50,-20,-1,0],[50,-20,1,0],[-50,20,-1,0],[50,20,1,0]]],
  ['dpdt','Double-pole changeover (DPDT)','',['COM1','NO1','NC1','COM2','NO2','NC2'],'contacts','dpdt',[[-50,-30,-1,0],[50,-50,1,0],[50,-10,1,0],[-50,30,-1,0],[50,10,1,0],[50,50,1,0]]],
  ['relayCoil','Relay coil','5 V',['A1','A2'],'contacts','relayCoil'],
  ['relayContact','Relay contact (NO)','',['COM','NO'],'contacts','switch'],
  ['relayNC','Relay contact (NC)','',['COM','NC'],'contacts','closedSwitch'],
  ['relayChangeover','Relay changeover contact','',['COM','NO','NC'],'contacts','changeover',[[-50,0,-1,0],[50,-20,1,0],[50,20,1,0]]],
  ['opampPowered','Op amp with power pins','',['IN+','IN−','OUT','V+','V−'],'analog','opampPowered',[[-50,-20,-1,0],[-50,20,-1,0],[50,0,1,0],[0,-60,0,-1],[0,60,0,1]]],
  ['comparator','Comparator','',['IN+','IN−','OUT','V+','V−'],'analog','block'],
  ['regulator','Voltage regulator','3.3 V',['IN','GND','OUT'],'analog','block'],
  ['rgbLed','RGB LED (common cathode)','',['R','G','B','K'],'output','rgbLed',[[-60,-30,-1,0],[-60,0,-1,0],[-60,30,-1,0],[60,0,1,0]]],
  ['sevenSegment','Seven-segment display (CC)','',['a','b','c','d','e','f','g','dp','K'],'output','block'],
  ['speaker','Loudspeaker','8 Ω',['+','−'],'output','speaker'],
  ['and','AND gate','',['A','B','Y'],'logic','block'],
  ['or','OR gate','',['A','B','Y'],'logic','block'],
  ['not','NOT gate','',['A','Y'],'logic','block'],
  ['nand','NAND gate','',['A','B','Y'],'logic','block'],
  ['nor','NOR gate','',['A','B','Y'],'logic','block'],
  ['xor','XOR gate','',['A','B','Y'],'logic','block'],
  ['xnor','XNOR gate','',['A','B','Y'],'logic','block'],
  ['schmitt','Schmitt-trigger inverter','',['A','Y'],'logic','block'],
  ['tristate','Tri-state buffer','',['A','EN','Y'],'logic','block'],
  ['dff','D flip-flop','',['D','CLK','Q','/Q'],'logic','block'],
  ['jkff','JK flip-flop','',['J','K','CLK','Q','/Q'],'logic','block'],
  ['srLatch','SR latch','',['S','R','Q','/Q'],'logic','block'],
  ['counter','4-bit counter','',['CLK','RESET','Q0','Q1','Q2','Q3'],'logic','block'],
  ['mux','2:1 multiplexer','',['D0','D1','SEL','Y'],'logic','block'],
  ['demux','1:2 demultiplexer','',['D','SEL','Y0','Y1'],'logic','block'],
  ['decoder','2:4 decoder','',['A0','A1','Y0','Y1','Y2','Y3'],'logic','block'],
  ['clock','Clock generator','1 kHz',['OUT','GND'],'logic','block'],
  ['adc','ADC module (MCP3008)','10 bit',['VDD','VREF','AGND','CLK','DOUT','DIN','/CS','DGND','CH0','CH1','CH2','CH3','CH4','CH5','CH6','CH7'],'boards','block'],
  ['dac','DAC module (MCP4725)','12 bit',['VCC','GND','SDA','SCL','OUT','A0'],'boards','block'],
  ['tempSensor','Temperature sensor (TMP102)','',['VCC','GND','SDA','SCL','ALERT','ADD0'],'boards','block'],
  ['lightSensor','Light sensor (BH1750)','',['VCC','GND','SDA','SCL','ADDR'],'boards','block'],
  ['oled','OLED module (SSD1306 I²C)','128 × 64',['VCC','GND','SDA','SCL'],'boards','block'],
  ['hbridge','H-bridge module (TB6612FNG)','',['VM','VCC','GND','STBY','AIN1','AIN2','PWMA','AO1','AO2','BIN1','BIN2','PWMB','BO1','BO2'],'boards','block'],
  ['uart','UART module','3.3 V',['VCC','GND','TX','RX'],'boards','block'],
];
for (const [kind,name,value,pins,category,glyph,positions] of additions) {
  catalog.push({kind,name,value,pins,category,glyph,positions});
}
const extendedModels = new Set(["capacitor", "elco", "variableCapacitor", "inductor", "variableInductor", "transformer", "acSupply", "pulseSource", "vcvs", "vccs", "ccvs", "cccs", "closedButton", "dpst", "dpdt"]);
const functionalModels = new Set(["varistor", "photodiode", "phototransistor", "varicap", "thyristor", "triac", "opamp", "opampPowered", "comparator", "regulator", "sensor", "relay", "relayCoil", "relayContact", "relayNC", "relayChangeover", "fuse", "motor", "servo", "speaker", "buzzer", "rgbLed", "sevenSegment", "connector", "hbridge"]);
const logicModels = new Set(["and", "or", "not", "nand", "nor", "xor", "xnor", "schmitt", "tristate", "dff", "jkff", "srLatch", "counter", "mux", "demux", "decoder", "clock"]);
const protocolModels = new Set(["i2c", "spi", "adc", "dac", "tempSensor", "lightSensor", "oled", "uart"]);
const additionalModels = new Set(['pot', 'rheostat', 'ldr', 'ntc', 'ptc', 'zener', 'schottky', 'bridge', 'npn', 'pnp', 'mosfet', 'pmosfet', 'njfet', 'pjfet', 'currentSource']);
const legacyModels = new Set(['pi','resistor','lamp','led','diode','switch','button','battery','supply','ground','junction','changeover','closedSwitch','voltmeter','ammeter']);
const legacyRoles = {
  resistor:['terminal','terminal'], led:['anode','cathode'], diode:['anode','cathode'],
  zener:['anode','cathode'], npn:['base','collector','emitter'], mosfet:['gate','drain','source'],
  pot:['end','end','wiper'], relay:['coil','coil','common','normally-open','normally-closed'],
  changeover:['common','normally-open','normally-closed'], battery:['positive','negative'],
  supply:['positive','negative'], ground:['reference'], junction:['junction'],
};
const valueTypes = {
  resistor:['Resistance','Ω'], rheostat:['Resistance','Ω'], pot:['Resistance','Ω'], ldr:['Reference resistance','Ω'],
  ntc:['Reference resistance','Ω'], ptc:['Reference resistance','Ω'],
  capacitor:['Capacitance','F'], elco:['Capacitance','F'], variableCapacitor:['Capacitance','F'],
  inductor:['Inductance','H'], variableInductor:['Inductance','H'],
  battery:['Voltage','V'], supply:['Voltage','V'], lamp:['Rated voltage','V'], relayCoil:['Rated voltage','V'],
  zener:['Breakdown voltage','V'], varistor:['Varistor voltage','V'], regulator:['Output voltage','V'],
  acSupply:['RMS voltage','V'], pulseSource:['High voltage','V'], currentSource:['Current','A'],
  ldr:['Resistance at 100 lx','Ω'],ntc:['Resistance at 25 °C','Ω'],ptc:['Resistance at 25 °C','Ω'],
  fuse:['Rated current','A'], speaker:['Impedance','Ω'], clock:['Frequency','Hz'],
};
const field = (key,label,unit,value,min,max) => ({key,label,unit,value,min,max});
const parameterSchemas = {
  lamp:[field('ratedPower','Rated power','W',1,0.001,100000)],
  pot:[field('position','Wiper position','%',50,0,100)],
  battery:[field('internalResistance','Internal resistance','Ω',0.05,0,1000000)],
  supply:[field('currentLimit','Current limit','A',1,0.000001,1000000)],
  capacitor:[field('ratedVoltage','Rated voltage','V',50,0.001,1000000),field('initialVoltage','Initial voltage','V',0,-1000000,1000000)],
  elco:[field('ratedVoltage','Rated voltage','V',16,0.001,1000000),field('initialVoltage','Initial voltage','V',0,-1000000,1000000)],
  inductor:[field('seriesResistance','Series resistance','Ω',0.1,0,1000000)],
  transformer:[field('ratio','Turns ratio N1/N2','',1,0.000001,1000000)],
  acSupply:[field('frequency','Frequency','Hz',50,0.000001,1000000000)],
  pulseSource:[field('lowVoltage','Low voltage','V',0,-1000000,1000000),field('frequency','Frequency','Hz',1000,0.000001,1000000000),field('dutyCycle','Duty cycle','%',50,0,100)],
  ldr:[field('illuminance','Illuminance','lx',100,0,1000000),field('gamma','Light exponent','',.7,.1,2),field('darkResistance','Dark resistance','Ω',10000000,1,1e12)],
  npn:[field('gain','DC current gain','',100,1,10000)],
  pnp:[field('gain','DC current gain','',100,1,10000)],
  mosfet:[field('threshold','Threshold magnitude','V',2,.01,100),field('transconductance','Transconductance parameter','A/V²',.02,.000001,100)],
  pmosfet:[field('threshold','Threshold magnitude','V',2,.01,100),field('transconductance','Transconductance parameter','A/V²',.02,.000001,100)],
  njfet:[field('pinchOff','Pinch-off magnitude','V',2,.01,100),field('transconductance','Transconductance parameter','A/V²',.001,.000001,100)],
  pjfet:[field('pinchOff','Pinch-off magnitude','V',2,.01,100),field('transconductance','Transconductance parameter','A/V²',.001,.000001,100)],
  ntc:[field('temperature','Temperature','°C',25,-273.15,1000),field('beta','Beta coefficient','K',3950,1,100000)],
  ptc:[field('temperature','Temperature','°C',25,-273.15,1000),field('alpha','Temperature coefficient','1/K',.00385,.000001,.1)],
  tempSensor:[field('temperature','Temperature','°C',25,-40,125)],
  lightSensor:[field('illuminance','Illuminance','lx',100,0,65535)],
  motor:[field('ratedVoltage','Rated voltage','V',6,0.001,1000000)],
  servo:[field('angle','Position','°',90,0,180)],
  relay:[field('coilVoltage','Rated coil voltage','V',5,0.001,1000000)],
};
parameterSchemas["capacitor"]=[{"key": "ratedVoltage", "label": "Rated voltage", "unit": "V", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "initialVoltage", "label": "Initial voltage", "unit": "V", "value": 0, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["elco"]=[{"key": "ratedVoltage", "label": "Rated voltage", "unit": "V", "value": 16, "min": 0.001, "max": 1000000.0}, {"key": "initialVoltage", "label": "Initial voltage", "unit": "V", "value": 0, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["variableCapacitor"]=[{"key": "initialVoltage", "label": "Initial voltage", "unit": "V", "value": 0, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["inductor"]=[{"key": "seriesResistance", "label": "Series resistance", "unit": "Ω", "value": 0.1, "min": 0, "max": 1000000.0}, {"key": "initialCurrent", "label": "Initial current", "unit": "A", "value": 0, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["variableInductor"]=[{"key": "seriesResistance", "label": "Series resistance", "unit": "Ω", "value": 0.1, "min": 0, "max": 1000000.0}, {"key": "initialCurrent", "label": "Initial current", "unit": "A", "value": 0, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["transformer"]=[{"key": "ratio", "label": "Turns ratio N1/N2", "unit": "", "value": 1, "min": 1e-06, "max": 1000000.0}, {"key": "primaryInductance", "label": "Primary inductance", "unit": "H", "value": 0.1, "min": 1e-09, "max": 1000000.0}, {"key": "coupling", "label": "Coupling coefficient", "unit": "", "value": 0.999, "min": 0.001, "max": 0.999999}, {"key": "windingResistance", "label": "Winding resistance", "unit": "Ω", "value": 1, "min": 0.001, "max": 1000000.0}];
parameterSchemas["acSupply"]=[{"key": "frequency", "label": "Frequency", "unit": "Hz", "value": 50, "min": 1e-06, "max": 1000000000.0}, {"key": "phase", "label": "Phase", "unit": "°", "value": 0, "min": -360, "max": 360}];
parameterSchemas["pulseSource"]=[{"key": "lowVoltage", "label": "Low voltage", "unit": "V", "value": 0, "min": -1000000.0, "max": 1000000.0}, {"key": "frequency", "label": "Frequency", "unit": "Hz", "value": 1000, "min": 1e-06, "max": 1000000000.0}, {"key": "dutyCycle", "label": "Duty cycle", "unit": "%", "value": 50, "min": 0, "max": 100}, {"key": "delay", "label": "Delay", "unit": "s", "value": 0, "min": 0, "max": 1000}];
parameterSchemas["vcvs"]=[];
parameterSchemas["vccs"]=[];
parameterSchemas["ccvs"]=[];
parameterSchemas["cccs"]=[];
parameterSchemas["closedButton"]=[];
parameterSchemas["dpst"]=[];
parameterSchemas["dpdt"]=[];
parameterSchemas["varistor"]=[{"key": "exponent", "label": "Nonlinearity exponent", "unit": "", "value": 20, "min": 1, "max": 50}, {"key": "referenceCurrent", "label": "Reference current", "unit": "A", "value": 0.001, "min": 1e-09, "max": 1}, {"key": "maximumCurrent", "label": "Maximum current", "unit": "A", "value": 100, "min": 0.001, "max": 1000000.0}];
parameterSchemas["photodiode"]=[{"key": "illuminance", "label": "Illuminance", "unit": "lx", "value": 100, "min": 0, "max": 1000000.0}, {"key": "responsivity", "label": "Optical current per lux", "unit": "A/lx", "value": 1e-07, "min": 1e-12, "max": 0.01}];
parameterSchemas["phototransistor"]=[{"key": "illuminance", "label": "Illuminance", "unit": "lx", "value": 100, "min": 0, "max": 1000000.0}, {"key": "responsivity", "label": "Optical current per lux", "unit": "A/lx", "value": 1e-06, "min": 1e-12, "max": 0.01}];
parameterSchemas["varicap"]=[{"key": "capacitance", "label": "Zero-bias capacitance", "unit": "F", "value": 5e-11, "min": 1e-15, "max": 0.001}, {"key": "junctionPotential", "label": "Junction potential", "unit": "V", "value": 0.7, "min": 0.01, "max": 100}, {"key": "grading", "label": "Grading coefficient", "unit": "", "value": 0.5, "min": 0, "max": 0.99}];
parameterSchemas["thyristor"]=[{"key": "gateThreshold", "label": "Gate threshold", "unit": "V", "value": 0.65, "min": 0.01, "max": 100}, {"key": "holdingCurrent", "label": "Holding current", "unit": "A", "value": 0.005, "min": 1e-06, "max": 100}, {"key": "onResistance", "label": "On resistance", "unit": "Ω", "value": 0.1, "min": 0.001, "max": 1000000.0}];
parameterSchemas["triac"]=[{"key": "gateThreshold", "label": "Gate threshold", "unit": "V", "value": 0.65, "min": 0.01, "max": 100}, {"key": "holdingCurrent", "label": "Holding current", "unit": "A", "value": 0.005, "min": 1e-06, "max": 100}, {"key": "onResistance", "label": "On resistance", "unit": "Ω", "value": 0.1, "min": 0.001, "max": 1000000.0}];
parameterSchemas["opamp"]=[{"key": "gain", "label": "Open-loop gain", "unit": "", "value": 100000, "min": 1, "max": 1000000000.0}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "positiveRail", "label": "Positive virtual rail", "unit": "V", "value": 15, "min": -1000000.0, "max": 1000000.0}, {"key": "negativeRail", "label": "Negative virtual rail", "unit": "V", "value": -15, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["opampPowered"]=[{"key": "gain", "label": "Open-loop gain", "unit": "", "value": 100000, "min": 1, "max": 1000000000.0}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "quiescentCurrent", "label": "Quiescent current", "unit": "A", "value": 0.001, "min": 0, "max": 1}];
parameterSchemas["comparator"]=[{"key": "gain", "label": "Open-loop gain", "unit": "", "value": 10000, "min": 1, "max": 1000000000.0}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "quiescentCurrent", "label": "Quiescent current", "unit": "A", "value": 0.001, "min": 0, "max": 1}];
parameterSchemas["regulator"]=[{"key": "dropout", "label": "Dropout voltage", "unit": "", "value": 1.2, "min": 0, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 0.1, "min": 0.001, "max": 1000000.0}, {"key": "quiescentCurrent", "label": "Quiescent current", "unit": "A", "value": 0.001, "min": 0, "max": 1}];
parameterSchemas["sensor"]=[{"key": "outputVoltage", "label": "Output voltage", "unit": "V", "value": 1.65, "min": 0, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 1000, "min": 0.001, "max": 1000000.0}, {"key": "quiescentCurrent", "label": "Quiescent current", "unit": "A", "value": 0.001, "min": 0, "max": 1}];
parameterSchemas["relay"]=[{"key": "coilVoltage", "label": "Rated coil voltage", "unit": "V", "value": 5, "min": 0.001, "max": 1000000.0}, {"key": "coilResistance", "label": "Coil resistance", "unit": "Ω", "value": 125, "min": 0.001, "max": 1000000.0}, {"key": "coilInductance", "label": "Coil inductance", "unit": "H", "value": 0.1, "min": 1e-09, "max": 1000000.0}, {"key": "pickup", "label": "Pickup fraction", "unit": "", "value": 0.8, "min": 0.01, "max": 2}, {"key": "dropout", "label": "Dropout fraction", "unit": "", "value": 0.2, "min": 0, "max": 1.99}];
parameterSchemas["relayCoil"]=[{"key": "coilResistance", "label": "Coil resistance", "unit": "Ω", "value": 125, "min": 0.001, "max": 1000000.0}, {"key": "coilInductance", "label": "Coil inductance", "unit": "H", "value": 0.1, "min": 1e-09, "max": 1000000.0}];
parameterSchemas["relayContact"]=[];
parameterSchemas["relayNC"]=[];
parameterSchemas["relayChangeover"]=[];
parameterSchemas["fuse"]=[{"key": "resistance", "label": "Resistance", "unit": "Ω", "value": 0.05, "min": 0.001, "max": 1000000.0}, {"key": "tripTime", "label": "Trip time factor", "unit": "s", "value": 0.1, "min": 1e-06, "max": 1000}];
parameterSchemas["motor"]=[{"key": "ratedVoltage", "label": "Rated voltage", "unit": "V", "value": 6, "min": 0.001, "max": 1000000.0}, {"key": "armatureResistance", "label": "Armature resistance", "unit": "Ω", "value": 10, "min": 0.001, "max": 1000000.0}, {"key": "armatureInductance", "label": "Armature inductance", "unit": "H", "value": 0.001, "min": 1e-09, "max": 1000000.0}, {"key": "torqueConstant", "label": "Torque/back-EMF constant", "unit": "Nm/A", "value": 0.02, "min": 1e-06, "max": 100}, {"key": "inertia", "label": "Rotor inertia", "unit": "kg m²", "value": 0.0001, "min": 1e-09, "max": 1000000.0}, {"key": "friction", "label": "Viscous friction", "unit": "Nm s/rad", "value": 0.0001, "min": 1e-09, "max": 1000000.0}, {"key": "loadTorque", "label": "Load torque", "unit": "Nm", "value": 0, "min": -1000000.0, "max": 1000000.0}];
parameterSchemas["servo"]=[{"key": "angle", "label": "Initial position", "unit": "°", "value": 90, "min": 0, "max": 180}, {"key": "controlVoltage", "label": "Control high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 24}, {"key": "responseTime", "label": "Response time", "unit": "s", "value": 0.1, "min": 1e-06, "max": 100}, {"key": "quiescentCurrent", "label": "Quiescent current", "unit": "A", "value": 0.01, "min": 1e-06, "max": 10}];
parameterSchemas["speaker"]=[{"key": "inductance", "label": "Inductance", "unit": "H", "value": 0.0001, "min": 1e-09, "max": 100}];
parameterSchemas["buzzer"]=[{"key": "resistance", "label": "Resistance", "unit": "Ω", "value": 100, "min": 0.001, "max": 1000000.0}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1, "min": 0.01, "max": 100}];
parameterSchemas["rgbLed"]=[];
parameterSchemas["sevenSegment"]=[];
parameterSchemas["connector"]=[];
parameterSchemas["hbridge"]=[];
parameterSchemas["and"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["or"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["not"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["nand"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["nor"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["xor"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["xnor"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["schmitt"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "initialState", "label": "Initial state", "unit": "", "value": 1, "min": 0, "max": 1}, {"key": "lowThreshold", "label": "Lower threshold", "unit": "V", "value": 0.8, "min": 0, "max": 100}, {"key": "highThreshold", "label": "Upper threshold", "unit": "V", "value": 2, "min": 0, "max": 100}];
parameterSchemas["tristate"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["dff"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "initialState", "label": "Initial state", "unit": "", "value": 0, "min": 0, "max": 1}];
parameterSchemas["jkff"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "initialState", "label": "Initial state", "unit": "", "value": 0, "min": 0, "max": 1}];
parameterSchemas["srLatch"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "initialState", "label": "Initial state", "unit": "", "value": 0, "min": 0, "max": 1}];
parameterSchemas["counter"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "initialState", "label": "Initial state", "unit": "", "value": 0, "min": 0, "max": 15}];
parameterSchemas["mux"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["demux"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["decoder"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "threshold", "label": "Input threshold", "unit": "V", "value": 1.65, "min": 0.01, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}];
parameterSchemas["clock"]=[{"key": "logicVoltage", "label": "Logic high voltage", "unit": "V", "value": 3.3, "min": 0.1, "max": 100}, {"key": "outputResistance", "label": "Output resistance", "unit": "Ω", "value": 50, "min": 0.001, "max": 1000000.0}, {"key": "dutyCycle", "label": "Duty cycle", "unit": "%", "value": 50, "min": 0, "max": 100}, {"key": "delay", "label": "Delay", "unit": "s", "value": 0, "min": 0, "max": 1000}];
parameterSchemas["i2c"]=[{"key": "address", "label": "Base I²C address", "unit": "", "value": 32, "min": 8, "max": 119}];
parameterSchemas["spi"]=[];
parameterSchemas["adc"]=[];
parameterSchemas["dac"]=[{"key": "address", "label": "Base I²C address", "unit": "", "value": 96, "min": 96, "max": 102}, {"key": "initialCode", "label": "Initial DAC code", "unit": "", "value": 0, "min": 0, "max": 4095}];
parameterSchemas["tempSensor"]=[{"key": "temperature", "label": "Temperature", "unit": "°C", "value": 25, "min": -40, "max": 125}];
parameterSchemas["lightSensor"]=[{"key": "illuminance", "label": "Illuminance", "unit": "lx", "value": 100, "min": 0, "max": 65535}];
parameterSchemas["oled"]=[{"key": "address", "label": "Base I²C address", "unit": "", "value": 60, "min": 60, "max": 61}];
parameterSchemas["uart"]=[];
const blockLabels = {
  comparator:'COMP',regulator:'REG',sevenSegment:'7 SEG',and:'&',or:'≥1',not:'1',nand:'&',nor:'≥1',xor:'=1',xnor:'=1',
  schmitt:'1',tristate:'BUF',dff:'D FF',jkff:'JK FF',srLatch:'SR',counter:'CTR4',mux:'MUX',demux:'DEMUX',decoder:'DEC',clock:'CLK',
  adc:'MCP3008',dac:'MCP4725',tempSensor:'TMP102',lightSensor:'BH1750',oled:'SSD1306',hbridge:'TB6612',uart:'UART',
  vcvs:'VCVS',vccs:'VCCS',ccvs:'CCVS',cccs:'CCCS',
};
for (const item of catalog) {
  item.category ??= Object.entries(categoryKinds).find(([,kinds])=>kinds.includes(item.kind))?.[0];
  const roleAlias={pnp:'npn',pmosfet:'mosfet',njfet:'mosfet',pjfet:'mosfet',schottky:'diode',photodiode:'diode',varicap:'diode',relayChangeover:'changeover',relayCoil:'resistor',rheostat:'pot'};
  item.roles = legacyRoles[item.kind] ?? (roleAlias[item.kind]&&legacyRoles[roleAlias[item.kind]]?.length===item.pins.length?legacyRoles[roleAlias[item.kind]]:item.pins.map(label => label));
  item.valueLabel = valueTypes[item.kind]?.[0] ?? 'Value / label';
  item.unit = valueTypes[item.kind]?.[1] ?? '';
  item.parameters = parameterSchemas[item.kind] ?? [];
  for(const parameter of item.parameters){parameter.integer=['initialState','address','initialCode'].includes(parameter.key);parameter.simulated=['lamp','battery','supply'].includes(item.kind)||additionalModels.has(item.kind)||extendedModels.has(item.kind)||functionalModels.has(item.kind)||logicModels.has(item.kind)||protocolModels.has(item.kind);}
  item.simulation = {model:(legacyModels.has(item.kind)||additionalModels.has(item.kind)||extendedModels.has(item.kind)||functionalModels.has(item.kind)||logicModels.has(item.kind)||protocolModels.has(item.kind))?item.kind:'none', status:(legacyModels.has(item.kind)||additionalModels.has(item.kind)||extendedModels.has(item.kind)||functionalModels.has(item.kind)||logicModels.has(item.kind)||protocolModels.has(item.kind))?(protocolModels.has(item.kind)?'protocol':'dc'):item.kind==='custom'?'assignable':'drawing'};
  // No exact IEC symbol identifier is claimed without checking the normative entry.
  item.standard = {family:'IEC 60617', style:item.category==='boards'||item.kind==='custom'?'functional-block':'IEC-style', reference:null, verified:false};
}
const template = kind => catalog.find(item=>item.kind===kind);
function parametersFor(part) {
  return Object.fromEntries((template(part.kind)?.parameters ?? []).map(spec=>[spec.key,part.parameters?.[spec.key]??spec.value]));
}
function validateParameters(part) {
  if (part.parameters === undefined) return;
  if (!part.parameters || typeof part.parameters !== 'object' || Array.isArray(part.parameters)) throw Error(translate('Invalid component parameters.'));
  const specs = template(part.kind).parameters;
  for (const [key,value] of Object.entries(part.parameters)) {
    const spec = specs.find(spec=>spec.key===key);
    if (!spec || typeof value!=='number' || !Number.isFinite(value) || value<spec.min || value>spec.max || spec.integer&&!Number.isInteger(value)) throw Error(translate('Invalid component parameters.'));
  }
}
function simulationInfo(part) {
  const model = part.simulationModel ?? template(part.kind)?.simulation.model ?? 'none';
  return {model,status:model==='none'?'drawing':part.kind==='custom'?'dc':template(part.kind)?.simulation.status??'dc'};
}
function blockPorts(part) {
  const outputs = {
    regulator:['OUT'], comparator:['OUT'], and:['Y'],or:['Y'],not:['Y'],nand:['Y'],nor:['Y'],xor:['Y'],xnor:['Y'],schmitt:['Y'],tristate:['Y'],
    dff:['Q','/Q'],jkff:['Q','/Q'],srLatch:['Q','/Q'],counter:['Q0','Q1','Q2','Q3'],mux:['Y'],demux:['Y0','Y1'],decoder:['Y0','Y1','Y2','Y3'],clock:['OUT'],
    adc:['DOUT'],dac:['OUT'],tempSensor:['ALERT'],hbridge:['AO1','AO2','BO1','BO2'],
    vcvs:['OUT+','OUT−'],vccs:['OUT+','OUT−'],ccvs:['OUT+','OUT−'],cccs:['OUT+','OUT−'],
  }[part.kind];
  const groups = outputs ? [part.pins.map((label,i)=>({label,i})).filter(p=>!outputs.includes(p.label)),part.pins.map((label,i)=>({label,i})).filter(p=>outputs.includes(p.label))]
    : [part.pins.map((label,i)=>({label,i})).filter(p=>p.i%2===0),part.pins.map((label,i)=>({label,i})).filter(p=>p.i%2===1)];
  const result=[];
  groups.forEach((group,side)=>group.forEach((pin,index)=>{
    result[pin.i]=[side?80:-80,(index-(group.length-1)/2)*20,side?1:-1,0];
  }));
  return result;
}
function catalogPorts(part) {
  const item=template(part.kind);
  return item?.positions ?? (item?.glyph==='block'||blockLabels[part.kind] ? blockPorts(part) : item?.glyph ? twoPorts : undefined);
}
function catalogBox(part) {
  const positions=catalogPorts(part);
  if (!positions) return null;
  return {w:Math.max(...positions.map(p=>Math.abs(p[0])))*2,h:Math.max(64,...positions.map(p=>Math.abs(p[1])*2+24))};
}

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));let serial=0;const id=()=>globalThis.crypto?.randomUUID?.()||`p-${Date.now()}-${++serial}`;
const line=(a,b,c,d)=>`<path d="M${a} ${b}L${c} ${d}"/>`;
const txt=(s,x,y,anchor='middle',size=13)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="currentColor" stroke="none">${esc(s)}</text>`;
function catalogGlyph(kind) {
  const item=template(kind), glyph=item?.glyph;
  if (!glyph) return null;
  const arrow='<path d="M-30 30L30 -30M20 -30H30V-20"/>';
  const lightIn='<path d="M-24 -44L-8 -28M-16 -28H-8V-36M-7 -50L9 -34M1 -34H9V-42"/>';
  if (glyph==='block'||blockLabels[kind]) return drawCatalogBlock({kind,pins:item.pins});
  switch(glyph) {
    case 'resistorArrow': return body('resistor')+arrow;
    case 'ldr': return body('resistor')+'<circle r="36"/>'+lightIn;
    case 'thermistor': return body('resistor')+'<path d="M-25 24H-17L23 -24"/>'+txt(kind==='ntc'?'−t°':'+t°',0,40,'middle',10);
    case 'varistor': return body('resistor')+'<path d="M-25 24H-17L23 -24"/>'+txt('U',-23,-24,'middle',10);
    case 'variableCapacitor': return body('capacitor')+arrow;
    case 'variableInductor': return body('inductor')+arrow;
    case 'schottky': return body('diode').replace('M16 -20V20','M10 -20H16V20H22');
    case 'photodiode': return body('diode')+lightIn;
    case 'varicap': return body('diode').replace('M16 -20V20','M16 -20V20M24 -20V20').replace('M16 0H50','M24 0H50');
    case 'pnp': return body('npn').replace('M20 30L8 28L14 19Z','M-8 15L4 17L-2 26Z');
    case 'pmosfet': return body('mosfet').replace('M-6 0L3 -5V5Z','M3 0L-6 -5V5Z');
    case 'njfet': case 'pjfet': return '<circle r="30"/><path d="M-50 0H10M10 -23V23M10 -18H20V-50M10 18H20V50"/>'+`<path d="${glyph==='njfet'?'M9 0L-2 -5V5Z':'M-5 0L6 -5V5Z'}" fill="currentColor"/>`;
    case 'phototransistor': return '<circle r="30"/><path d="M-12 -22V22M-12 -12L-20 -30V-50M-12 12L20 30V50"/><path d="M20 30L8 28L14 19Z" fill="currentColor"/>'+lightIn;
    case 'thyristor': return body('diode')+'<path d="M16 15L20 30V50"/>';
    case 'triac': return '<path d="M-50 0H-25M25 0H50M-25 -22L15 -7L-25 8ZM15 -24V9M25 -8L-15 7L25 22ZM-15 -9V24M15 22L20 30V50"/>';
    case 'bridge': return '<path d="M0 -50V-30M0 30V50M30 0H50M-30 0H-50"/>'+[[15,-15,45],[15,15,-45],[-15,-15,-45],[-15,15,45]].map(([x,y,a])=>`<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-21.213 0H-6M6 0H21.213M-6 -7L6 0L-6 7ZM6 -8V8"/></g>`).join('')+txt('+',38,-12,'middle',11)+txt('−',-38,-12,'middle',11);
    case 'acSupply': return '<path d="M-50 0H-22M22 0H50"/><circle r="22"/><path d="M-15 0C-10 -18 -5 -18 0 0S10 18 15 0"/>';
    case 'currentSource': return '<path d="M-50 0H-22M22 0H50M-13 0H13M6 -6L13 0L6 6"/><circle r="22"/>';
    case 'pulseSource': return '<path d="M-50 0H-22M22 0H50M-15 8H-8V-8H8V8H15"/><circle r="22"/>';
    case 'closedButton': return body('button')+'<path d="M-18 0H18M-5 -7L5 7"/>';
    case 'dpst': return [-20,20].map(y=>`<g transform="translate(0 ${y})">${body('switch')}</g>`).join('')+'<path d="M0 -30V10" stroke-dasharray="3 3"/>';
    case 'dpdt': return [-30,30].map(y=>`<g transform="translate(0 ${y})">${body('changeover')}</g>`).join('')+'<path d="M0 -40V20" stroke-dasharray="3 3"/>';
    case 'relayCoil': return '<path d="M-50 0H-25M25 0H50"/><rect x="-25" y="-18" width="50" height="36"/><path d="M-16 10L16 -10"/>';
    case 'switch': case 'closedSwitch': case 'changeover': return body(glyph);
    case 'opampPowered': return '<path d="M-50 -20H-22M-50 20H-22M-22 -40L38 0L-22 40ZM38 0H50M0 -60V-25M0 25V60"/>'+txt('+',-13,-16,'middle',10)+txt('−',-13,24,'middle',10);
    case 'rgbLed': return '<path d="M-60 -30H-28M-60 0H-28M-60 30H-28M20 -30V30M20 0H60"/>'+[-30,0,30].map(y=>`<path d="M-28 ${y-9}L-8 ${y}L-28 ${y+9}ZM-8 ${y-10}V${y+10}M-8 ${y}H20"/>`).join('')+'<path d="M-4 -46L10 -60M3 -60H10V-53"/>';
    case 'speaker': return '<path d="M-50 0H-20M20 0H50M-20 -14H0L20 -28V28L0 14H-20ZM28 -18Q42 0 28 18"/>';
    default: throw Error('Unknown catalog glyph: '+glyph);
  }
}
function drawCatalogBlock(part,paper='white') {
  const positions=blockPorts(part), size=catalogBox(part), height=Math.max(60,size.h-4);
  let out=`<rect x="-60" y="${-height/2}" width="120" height="${height}" fill="${paper}"/>`;
  part.pins.forEach((label,i)=>{
    const [x,y]=positions[i],left=x<0,edge=left?-60:60;
    out+=line(x,y,edge,y)+txt(label,left?-55:55,y-4,left?'start':'end',9);
    if(label==='CLK')out+=`<path d="M-60 ${y-5}L-53 ${y}L-60 ${y+5}"/>`;
    if(label==='Y'&&['not','nand','nor','xnor','schmitt'].includes(part.kind))out+=`<circle cx="65" cy="${y}" r="4" fill="${paper}"/>`;
  });
  if(part.kind==='sevenSegment')out+='<path d="M-10 -22H10M-12 -20V-2M12 -20V-2M-10 0H10M-12 2V20M12 2V20M-10 22H10"/><circle cx="20" cy="23" r="2"/>';
  else out+=txt(blockLabels[part.kind],0,4,'middle',part.kind==='and'||part.kind==='nand'?20:10);
  if(part.kind==='schmitt')out+='<path d="M-9 23V13H4V6M-4 23V16H9V6"/>';
  return out;
}

function body(k){const extra=catalogGlyph(k);if(extra!==null)return extra;let leads='<path d="M-50 0H-20M20 0H50"/>',diode='<path d="M-16 -18L16 0L-16 18ZM16 -20V20"/>';switch(k){
case'resistor':return '<path d="M-50 0H-28M28 0H50"/><rect x="-28" y="-10" width="56" height="20"/>';
case'led':return '<path d="M-50 0H-16M16 0H50"/>'+diode+'<path d="M-2 -24L13 -39M4 -39H13V-30M13 -19L28 -34M19 -34H28V-25"/>';
case'inductor':return '<path d="M-50 0H-30a7.5 12 0 0 1 15 0a7.5 12 0 0 1 15 0a7.5 12 0 0 1 15 0a7.5 12 0 0 1 15 0H50"/>';
case'transformer':return '<path d="M-50 -20H-22a9 5 0 0 1 0 10a9 5 0 0 1 0 10a9 5 0 0 1 0 10a9 5 0 0 1 0 10H-50M50 -20H22a9 5 0 0 0 0 10a9 5 0 0 0 0 10a9 5 0 0 0 0 10a9 5 0 0 0 0 10H50M-4 -25V25M4 -25V25"/>';
case'changeover':return '<path d="M-50 0H-19M-16 -2L16 -18M22 -20H50M22 20H50"/><circle cx="-18" r="2"/><circle cx="20" cy="-20" r="2"/><circle cx="20" cy="20" r="2"/>';
case'closedSwitch':return '<path d="M-50 0H-19M19 0H50M-18 0H18M-5 -15L5 15"/><circle cx="-18" r="2"/><circle cx="18" r="2"/>';
case'zener':return '<path d="M-50 0H-16M16 0H50M-16 -18L16 0L-16 18ZM9 -20H16V20H23"/>';
case'opamp':return '<path d="M-50 -15H-22M-50 15H-22M-22 -32L35 0L-22 32ZM35 0H50"/>'+txt('+',-13,-11,'middle',10)+txt('−',-13,19,'middle',10);
case'voltmeter':return leads+'<circle r="22"/>'+txt('V',0,6,'middle',17);
case'ammeter':return leads+'<circle r="22"/>'+txt('A',0,6,'middle',17);
case'diode':return '<path d="M-50 0H-16M16 0H50"/>'+diode;
case'lamp':return leads+'<circle r="22"/><path d="M-15 -15L15 15M-15 15L15 -15"/>';
case'switch':return '<path d="M-50 0H-19M19 0H50M-16 -2L16 -22"/><circle cx="-18" r="2"/><circle cx="18" r="2"/>';
case'button':return '<path d="M-50 0H-19M19 0H50M-25 -12H25M0 -12V-25M-12 -25H12"/><circle cx="-18" r="2"/><circle cx="18" r="2"/>';
case'capacitor':return '<path d="M-50 0H-7M7 0H50M-7 -24V24M7 -24V24"/>';
case'elco':return '<path d="M-50 0H-7M7 0H50M-7 -24V24M12 -24Q2 0 12 24M-25 -24H-13M-19 -30V-18"/>';
case'motor':return leads+'<circle r="22"/>'+txt('M',0,7,'middle',20);
case'servo':return '<rect x="-28" y="-32" width="56" height="64"/><path d="M-50 -20H-28M-50 20H-28M28 0H50"/>'+txt('M',0,7,'middle',20);
case'battery':return '<path d="M-50 0H-8M8 0H50M-8 -25V25M8 -12V12"/>'+txt('+',-23,-17);
case'supply':return leads+'<circle r="22"/>'+txt('+',-9,5)+txt('−',10,5);
case'buzzer':return leads+'<path d="M-20 -17H2L20 -29V29L2 17H-20ZM28 -20Q44 0 28 20"/>';
case'ground':return '<path d="M0 -50V0M-25 0H25M-16 9H16M-6 18H6"/>';
case'junction':return '<circle r="4" fill="currentColor"/>';
case'fuse':return leads+'<rect x="-20" y="-10" width="40" height="20"/><path d="M-20 0H20"/>';
case'pot':return leads+'<rect x="-20" y="-10" width="40" height="20"/><path d="M0 -50V-12M-5 -19L0 -12L5 -19"/>';
case'npn':return '<circle r="30"/><path d="M-50 0H-12M-12 -22V22M-12 -12L20 -30V-50M-12 12L20 30V50"/><path d="M20 30L8 28L14 19Z" fill="currentColor"/>';
case'mosfet':return '<circle r="30"/><path d="M-50 0H-15M-15 -22V22M-7 -22V-10M-7 -5V5M-7 10V22M-7 -18H20V-50M-7 18H20V50M20 0H-7"/><path d="M-6 0L3 -5V5Z" fill="currentColor"/>';
case'relay':return '<rect x="-30" y="-22" width="25" height="44"/><path d="M-50 -20H-30M-50 20H-30M50 30H24V10L15 -13M50 -30H15V-22M50 0H35"/><path d="M-5 0H8" stroke-dasharray="3 3"/>';
case'pi':return '<rect x="-28" y="-35" width="56" height="70"/>'+txt('GPIO',0,5,'middle',12)+'<path d="M28 -20H50M28 0H50M28 20H50"/>';
default:return '<rect x="-28" y="-30" width="56" height="60"/><path d="M-50 -18H-28M-50 18H-28M28 -18H50M28 18H50"/>'+txt(k==='i2c'?'I²C':k==='spi'?'SPI':k==='connector'?'J':'IC',0,5,'middle',15);
}}
const icon=k=>{const box=catalogBox({kind:k,pins:template(k)?.pins??[]});const view=box?`${-box.w/2-12} ${-box.h/2-12} ${box.w+24} ${box.h+24}`:'-60 -55 120 110';return `<svg viewBox="${view}" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${body(k)}</g></svg>`;};
function make(kind,x,y){let t=catalog.find(c=>c.kind===kind)||catalog.find(c=>c.kind==='custom');return{id:id(),kind:t.kind,name:translate(t.name),value:translate(t.value),pins:[...t.pins],x,y,rotation:0,piPins:kind==='pi'?[1,11,25]:[]};}
const piHeight=p=>Math.max(480,(p.piPins.length+2)*40);
const GRID_SIZE = 20;
const grid = value => Math.round(value / GRID_SIZE) * GRID_SIZE;
const partOrigin = p => p.kind === 'pi' ? {x:grid(p.x), y:grid(p.y)} : p;
const hexColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function readSymbol(raw) {
  const bad = () => { throw Error(translate('Ungültiges Symbol.')); };
  const coordinate = n => Number.isFinite(n) && Math.abs(n) <= 100;
  if (!raw || raw.version !== 1 || typeof raw.name !== 'string' || !raw.name.trim() ||
      raw.name.length > 100 || !Array.isArray(raw.shapes) || !raw.shapes.length || raw.shapes.length > 100 ||
      !Array.isArray(raw.pins) || raw.pins.length > 40) bad();
  const shapes = raw.shapes.map(shape => {
    if (!shape || !['line', 'rect', 'ellipse'].includes(shape.type) ||
        ![shape.x1, shape.y1, shape.x2, shape.y2].every(coordinate)) bad();
    const {type, x1, y1, x2, y2} = shape;
    return {type, x1, y1, x2, y2};
  });
  const locations = new Set();
  const terminals = raw.pins.map(pin => {
    if (!pin || !coordinate(pin.x) || !coordinate(pin.y) ||
        ![[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dy]) => pin.dx === dx && pin.dy === dy) ||
        typeof pin.label !== 'string' || !pin.label.trim() || pin.label.length > 80) bad();
    const {x, y, dx, dy, label} = pin;
    const key = x + ',' + y;
    if (locations.has(key)) bad();
    locations.add(key);
    return {x, y, dx, dy, label};
  });
  return {version:1, name:raw.name.trim(), shapes, pins:terminals};
}

function contactBody(kind,actuated){
  kind=({relayContact:"switch",relayNC:"closedSwitch",relayChangeover:"changeover"})[kind]||kind;
  let markup=body(kind);
  if(['switch','dpst'].includes(kind)&&actuated)markup=markup.replaceAll('M-50 0H-19M19 0H50M-16 -2L16 -22','M-50 0H-19M19 0H50M-18 0H18');
  if(kind==='button'&&actuated)markup+='<path d="M-18 0H18"/>';
  if(kind==='closedSwitch'&&actuated)markup=markup.replace('M-18 0H18M-5 -15','M-18 0L16 -20M-5 -15');
  if(kind==='closedButton'&&actuated)markup=markup.replace('M-18 0H18M-5 -7','M-18 0L16 -20M-5 -7');
  if(['changeover','dpdt'].includes(kind))markup=markup.replaceAll('M-50 0H-19M-16 -2L16 -22M22 -20H50M22 20H50',`M-50 0H-18L20 ${actuated?-20:20}M22 -20H50M22 20H50`);
  return markup;
}
function deviceMarkup(part,measurement,showLabel=true){
  const state=measurement?.device;if(!state)return '';
  let out='',label='';
  if(Array.isArray(state.channels))out+=`<g transform="rotate(${part.rotation})">${state.channels.map((v,k)=>`<path d="M-28 ${[-30,0,30][k]-9}L-8 ${[-30,0,30][k]}L-28 ${[-30,0,30][k]+9}Z" fill="${['#dd3344','#22ad66','#337ddd'][k]}" fill-opacity="${Math.max(0,Math.min(1,v))}" stroke="none"/>`).join('')}</g>`;
  if(Array.isArray(state.segments)){
    const paths=['M-10 -22H10','M12 -20V-2','M12 2V20','M-10 22H10','M-12 2V20','M-12 -20V-2','M-10 0H10'];
    out+=`<g transform="rotate(${part.rotation})" fill="none" stroke-width="4" stroke-linecap="round">${paths.map((d,k)=>`<path d="${d}" stroke="${state.segments[k]?'#e3424e':'#c3cbca'}"/>`).join('')}<circle cx="20" cy="23" r="3" stroke="none" fill="${state.segments[7]?'#e3424e':'#c3cbca'}"/></g>`;
  }
  if(state.powered===false)label=translate('Unpowered');
  else if(state.sampleValid===false)label=translate('No sample yet');
  else if(typeof state.temperature==='number')label=state.temperature.toFixed(2)+' °C';
  else if(typeof state.lux==='number')label=state.lux.toFixed(1)+' lx';
  else if(typeof state.code==='number')label=translate('Code')+' '+state.code;
  else if(typeof state.rpm==='number')label=state.rpm.toFixed(1)+' rpm';
  else if(typeof state.angle==='number')label=!state.powered?translate('Unpowered'):state.signalValid?state.angle.toFixed(1)+'°':translate('No valid PWM');
  else if(typeof state.blown==='boolean')label=state.blown?translate('Fuse blown'):translate('Fuse intact');
  else if(typeof state.energized==='boolean')label=state.energized?translate('Energized'):translate('Released');
  else if(typeof state.latched==='boolean')label=state.latched?translate('Latched'):translate('Blocking');
  else if(typeof state.active==='boolean')label=state.active?translate('Active'):translate('Off');
  else if(Array.isArray(state.outputs))label=part.kind==='counter'?'N = '+state.outputs.reduce((n,b,k)=>n+(b?2**k:0),0):state.outputs.map(Number).join(' · ');
  else if(typeof state.powered==='boolean')label=state.powered?translate('Powered'):translate('Unpowered');
  if(label&&showLabel){const box=rect(part);out+=txt(label,0,Math.max(88,box.y+box.h-part.y+40),'middle',11);}
  if(Array.isArray(state.display)&&state.display.length===1024&&state.powered){
    let pixels='';const scale=50/128;
    state.display.forEach((value,i)=>{for(let bit=0;bit<8;bit++)if(value&(1<<bit)){const x=-25+(i%128)*scale,y=-12.5+(Math.floor(i/128)*8+bit)*scale;pixels+=`M${x} ${y}h${scale}v${scale}h${-scale}Z`;}});
    out+=`<g transform="rotate(${part.rotation})"><rect x="-28" y="-15" width="56" height="30" fill="#071b26" stroke="none"/><path d="${pixels}" fill="#61e6ec" fill-opacity="${Math.max(0,Math.min(1,(state.contrast??255)/255))}" stroke="none"/></g>`;
  }
  return out;
}
function shapeMarkup(shape) {
  const {type, x1, y1, x2, y2} = shape;
  if (type === 'line') return line(x1, y1, x2, y2);
  const w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
  return type === 'rect'
    ? `<rect x="${Math.min(x1,x2)}" y="${Math.min(y1,y2)}" width="${w}" height="${h}"/>`
    : `<ellipse cx="${(x1+x2)/2}" cy="${(y1+y2)/2}" rx="${w/2}" ry="${h/2}"/>`;
}

function symbolBox(symbol) {
  const xs = symbol.shapes.flatMap(s => [s.x1, s.x2]).concat(symbol.pins.map(p => p.x));
  const ys = symbol.shapes.flatMap(s => [s.y1, s.y2]).concat(symbol.pins.map(p => p.y));
  const x = Math.min(...xs) - 7, y = Math.min(...ys) - 7;
  return {x, y, w:Math.max(...xs)-x+7, h:Math.max(...ys)-y+7};
}

function symbolSVG(symbol) {
  const {x,y,w,h} = symbolBox(symbol);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><title>${esc(symbol.name)}</title><g fill="none" stroke="#172a32" stroke-width="1.6" stroke-linecap="round">${symbol.shapes.map(shapeMarkup).join('')}</g></svg>`;
}

function makeSymbol(symbol, x, y) {
  const drawing = readSymbol(symbol);
  return {...make('custom', x, y), name:drawing.name, pins:drawing.pins.map(p => p.label), symbol:drawing};
}

const additionalPorts = {
  changeover: [[-50,0,-1,0],[50,-20,1,0],[50,20,1,0]],
  transformer: [[-50,-20,-1,0],[-50,20,-1,0],[50,-20,1,0],[50,20,1,0]],
  opamp: [[-50,-15,-1,0],[-50,15,-1,0],[50,0,1,0]],
};

const moduleKind=k=>['i2c','spi','sensor','connector','custom'].includes(k);
function localPorts(p){if(p.kind==='pi'){let n=p.piPins.length,h=piHeight(p);return p.piPins.map((pin,i)=>({key:String(pin),label:`Pin ${pin}`,detail:pins[pin-1],x:80,y:n===1?0:grid(-h/2+40+i*(h-80)/(n-1)),dx:1,dy:0}));}if(p.kind==='ground')return[{key:'0',label:'GND',x:0,y:-50,dx:0,dy:-1}];if(p.kind==='junction')return[{key:'0',label:'',x:0,y:0,dx:1,dy:0}];if(p.symbol)return p.symbol.pins.map((pin,i)=>({...pin,key:String(i)}));
let c;
if(catalogPorts(p))c=catalogPorts(p);
else if(additionalPorts[p.kind])c=additionalPorts[p.kind];
else if(p.kind==='npn'||p.kind==='mosfet')c=[[-50,0,-1,0],[20,-50,0,-1],[20,50,0,1]];
else if(p.kind==='pot')c=[[-50,0,-1,0],[50,0,1,0],[0,-50,0,-1]];
else if(p.kind==='servo')c=[[-50,-20,-1,0],[-50,20,-1,0],[50,0,1,0]];
else if(p.kind==='relay')c=[[-50,-20,-1,0],[-50,20,-1,0],[50,30,1,0],[50,-30,1,0],[50,0,1,0]];
else if(p.pins.length===2&&!moduleKind(p.kind))c=[[-50,0,-1,0],[50,0,1,0]];
else c=p.pins.map((_,i)=>[i%2===0?-65:65,Math.floor(i/2)*25-(Math.ceil(p.pins.length/2)-1)*12.5,i%2===0?-1:1,0]);return p.pins.map((label,i)=>({key:String(i),label,x:c[i][0],y:c[i][1],dx:c[i][2],dy:c[i][3]}));}
function ports(p){let r=p.rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r),o=partOrigin(p);return localPorts(p).map(q=>({...q,x:Math.round((o.x+q.x*c-q.y*s)*100)/100,y:Math.round((o.y+q.x*s+q.y*c)*100)/100,dx:Math.round(q.dx*c-q.dy*s)||0,dy:Math.round(q.dx*s+q.dy*c)||0}));}
function endpoint(d,e){let p=d.parts.find(p=>p.id===e.part);return p&&ports(p).find(q=>q.key===String(e.pin));}
function rect(p) {
  if (p.kind === 'pi') {
    const {x,y} = partOrigin(p);
    return {x:x-80, y:y-piHeight(p)/2, w:160, h:piHeight(p)};
  }
  if (p.symbol) {
    const {x,y,w,h} = symbolBox(p.symbol);
    const corners = [[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([x,y]) => {
      for (let turn = 0; turn < p.rotation/90; turn++) [x,y] = [-y,x];
      return {x:p.x+x,y:p.y+y};
    });
    const left = Math.min(...corners.map(p => p.x)), top = Math.min(...corners.map(p => p.y));
    return {x:left,y:top,w:Math.max(...corners.map(p => p.x))-left,h:Math.max(...corners.map(p => p.y))-top};
  }
  let h = moduleKind(p.kind) ? Math.max(60, Math.ceil(p.pins.length/2)*25+20) : 64;
  let w = moduleKind(p.kind) ? 80 : 64;
  const catalogSize = catalogBox(p);
  if (catalogSize) ({w,h} = catalogSize);
  if (p.rotation%180) [w,h] = [h,w];
  return {x:p.x-w/2, y:p.y-h/2, w, h};
}
const point = ({x, y}) => ({x, y});
const samePoint = (a, b) => a.x === b.x && a.y === b.y;
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const sameEnd = (a, b) => a.part === b.part && String(a.pin) === String(b.pin);

function simplify(points) {
  const result = [];
  for (const p of points) {
    const last = result.at(-1);
    if (last && samePoint(last, p)) continue;
    const previous = result.at(-2);
    if (previous && distance(previous, last) + distance(last, p) === distance(previous, p) &&
        (previous.x === last.x && last.x === p.x || previous.y === last.y && last.y === p.y)) {
      result.pop();
    }
    result.push(point(p));
  }
  return result;
}

function orthogonal(points) {
  const result = [];
  for (const p of points) {
    const previous = result.at(-1);
    if (previous && previous.x !== p.x && previous.y !== p.y) {
      const before = result.at(-2);
      const horizontalFirst = before ? before.x === previous.x : Math.abs(previous.x - p.x) >= Math.abs(previous.y - p.y);
      result.push(horizontalFirst ? {x:p.x, y:previous.y} : {x:previous.x, y:p.y});
    }
    result.push(p);
  }
  return simplify(result);
}

function moveSegment(points, index, movement) {
  const a = points[index], b = points[index + 1];
  const axis = a.y === b.y ? 'y' : 'x';
  const shiftedA = {...a, [axis]: a[axis] + movement[axis]};
  const shiftedB = {...b, [axis]: b[axis] + movement[axis]};
  const left = index === 0 ? [a, shiftedA] : [shiftedA];
  const right = index + 1 === points.length - 1 ? [shiftedB, b] : [shiftedB];
  return orthogonal([...points.slice(0, index), ...left, ...right, ...points.slice(index + 2)]);
}

function moveCorner(points, index, movement) {
  const result = points.map(point);
  const corner = points[index];
  const before = points[index - 1], after = points[index + 1];
  const moved = {x: corner.x + movement.x, y: corner.y + movement.y};
  result[index] = moved;
  const beforeAxis = before.x === corner.x ? 'x' : 'y';
  const afterAxis = after.x === corner.x ? 'x' : 'y';
  if (index + 1 === points.length - 1) {
    result.splice(index + 1, 0, {...after, [afterAxis]: moved[afterAxis]});
  } else {
    result[index + 1][afterAxis] = moved[afterAxis];
  }
  if (index === 1) {
    result.splice(index, 0, {...before, [beforeAxis]: moved[beforeAxis]});
  } else {
    result[index - 1][beforeAxis] = moved[beforeAxis];
  }
  return orthogonal(result);
}

function splitPoint(points, index, position) {
  const a = points[index], b = points[index + 1];
  const axis = a.x === b.x ? 'y' : 'x';
  const lo = Math.min(a[axis], b[axis]), hi = Math.max(a[axis], b[axis]);
  const value = Math.abs(position[axis] - lo) <= 5 ? lo :
    Math.abs(position[axis] - hi) <= 5 ? hi : Math.round(position[axis] / 10) * 10;
  return {...a, [axis]: Math.max(lo, Math.min(hi, value))};
}

function splitWire(d, wire, points, index, split) {
  if (samePoint(split, points[0])) return wire.a;
  if (samePoint(split, points.at(-1))) return wire.b;
  const junction = make('junction', split.x, split.y);
  const node = {part: junction.id, pin: '0'};
  const first = simplify([...points.slice(0, index + 1), split]);
  const last = simplify([split, ...points.slice(index + 1)]);
  const start = {...wire, b: node, manual: true, bends: first.slice(1, -1)};
  const end = {...wire, id: id(), a: node, manual: true, bends: last.slice(1, -1)};
  d.parts.push(junction);
  d.wires.splice(d.wires.indexOf(wire), 1, start, end);
  return node;
}

function tracks() {
  return {horizontal: new Map(), vertical: new Map()};
}

function segment(a, b) {
  const vertical = a.x === b.x;
  const axis = vertical ? 'y' : 'x';
  return {
    direction: vertical ? 'vertical' : 'horizontal',
    line: vertical ? a.x : a.y,
    lo: Math.min(a[axis], b[axis]),
    hi: Math.max(a[axis], b[axis]),
  };
}

function addTracks(occupied, points) {
  for (let i = 1; i < points.length; i++) {
    const {direction, line, lo, hi} = segment(points[i - 1], points[i]);
    const lines = occupied[direction];
    if (!lines.has(line)) lines.set(line, []);
    lines.get(line).push({lo, hi});
  }
}

function overlap(occupied, a, b) {
  const {direction, line, lo, hi} = segment(a, b);
  return (occupied[direction].get(line) ?? []).reduce((length, span) =>
    length + Math.max(0, Math.min(hi, span.hi) - Math.max(lo, span.lo)), 0);
}

function overlapLength(points, others) {
  const occupied = tracks();
  for (const other of others) addTracks(occupied, other);
  return points.slice(1).reduce((length, p, i) => length + overlap(occupied, points[i], p), 0);
}

function selfOverlap(points) {
  const occupied = tracks();
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += overlap(occupied, points[i - 1], points[i]);
    addTracks(occupied, [points[i - 1], points[i]]);
  }
  return length;
}

function lead(d, terminal, p) {
  return d.parts.find(part => part.id === terminal.part)?.kind === 'junction' ? point(p) :
    {x: p.x + p.dx * 20, y: p.y + p.dy * 20};
}

function crossesPart(a, b, r) {
  return a.x === b.x
    ? a.x > r.x && a.x < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h
    : a.y > r.y && a.y < r.y + r.h && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w;
}

function searchRoute(start, end, obstacles, occupied, leads) {
  const spacing = 12;
  const coordinates = (a, b, edges, used) => {
    const margin = 45;
    const lo = Math.min(a, b, ...edges) - margin;
    const hi = Math.max(a, b, ...edges) + margin;
    const lanes = [...used.keys()].filter(value => value >= lo && value <= hi);
    return [...new Set([a, b, a - spacing, a + spacing, b - spacing, b + spacing, ...edges,
      ...lanes.flatMap(value => [value - spacing, value + spacing])])].sort((x, y) => x - y);
  };
  const xs = coordinates(start.x, end.x, obstacles.flatMap(r => [r.x, r.x + r.w]), occupied.vertical);
  const ys = coordinates(start.y, end.y, obstacles.flatMap(r => [r.y, r.y + r.h]), occupied.horizontal);
  const width = xs.length, height = ys.length;
  const key = p => ys.indexOf(p.y) * width + xs.indexOf(p.x);
  const at = n => ({x: xs[n % width], y: ys[Math.floor(n / width)]});
  const first = key(start), last = key(end);
  const queue = [];
  function push(node, g) {
    const entry = {node, g, priority: g + distance(at(node), end)};
    let index = queue.length;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (queue[parent].priority <= entry.priority) break;
      queue[index] = queue[parent];
      index = parent;
    }
    queue[index] = entry;
  }
  function pop() {
    const root = queue[0], last = queue.pop();
    if (!queue.length) return root;
    let index = 0;
    while (index * 2 + 1 < queue.length) {
      let child = index * 2 + 1;
      if (queue[child + 1]?.priority < queue[child].priority) child++;
      if (queue[child].priority >= last.priority) break;
      queue[index] = queue[child];
      index = child;
    }
    queue[index] = last;
    return root;
  }
  const score = new Map([[first, 0]]), previous = new Map();
  push(first, 0);
  for (let iterations = 0; queue.length && iterations < 18000; iterations++) {
    const {node, g} = pop();
    if (g !== score.get(node)) continue;
    if (node === last) {
      const result = [];
      for (let index = node; index !== undefined; index = previous.get(index)) result.push(at(index));
      return result.reverse();
    }
    const x = node % width, y = Math.floor(node / width);
    const next = [];
    if (x > 0) next.push(node - 1);
    if (x + 1 < width) next.push(node + 1);
    if (y > 0) next.push(node - width);
    if (y + 1 < height) next.push(node + width);
    const a = at(node);
    for (const neighbor of next) {
      const b = at(neighbor);
      if (obstacles.some(r => crossesPart(a, b, r)) ||
          overlap(occupied, a, b) > 0 || overlap(leads, a, b) > 0) continue;
      const prior = previous.get(node);
      const turns = prior !== undefined && at(prior).x !== b.x && at(prior).y !== b.y;
      const cost = g + distance(a, b) + (turns ? 10 : 0.01);
      if (cost >= (score.get(neighbor) ?? Infinity)) continue;
      score.set(neighbor, cost);
      previous.set(neighbor, node);
      push(neighbor, cost);
    }
  }
  return null;
}

function routeWire(d, wire, occupied, obstacles) {
  const a = endpoint(d, wire.a), b = endpoint(d, wire.b);
  if (!a || !b) return [];
  if (samePoint(a, b)) return [point(a), point(b)];
  const start = lead(d, wire.a, a), end = lead(d, wire.b, b);
  if (wire.manual || wire.bends?.length) {
    const manual = orthogonal([a, ...wire.bends, b]);
    const overlapAllowance = overlap(occupied, a, start) + overlap(occupied, end, b);
    const unwanted = manual.slice(1).reduce((length, p, i) => length + overlap(occupied, manual[i], p), 0);
    if (unwanted <= overlapAllowance && !selfOverlap(manual)) return manual;
  }
  if ((a.x === b.x || a.y === b.y) && !overlap(occupied, a, b) &&
      !obstacles.some(r => crossesPart(a, b, r))) return simplify([a, b]);
  const leads = tracks();
  addTracks(leads, [a, start]);
  addTracks(leads, [end, b]);
  const avoid = searchRoute(start, end, obstacles, occupied, leads);
  if (avoid) return orthogonal([a, ...avoid, b]);
  const unobstructed = searchRoute(start, end, [], occupied, leads);
  return orthogonal([a, ...(unobstructed ?? [start, end]), b]);
}

function routes(d) {
  const occupied = tracks();
  const obstacles = d.parts.filter(p => p.kind !== 'junction').map(p => {
    const r = rect(p);
    return {x:r.x - 7, y:r.y - 7, w:r.w + 14, h:r.h + 14};
  });
  const result = new Array(d.wires.length);
  const place = (wire, index) => {
    result[index] = routeWire(d, wire, occupied, obstacles);
    addTracks(occupied, result[index]);
  };
  const manual = wire => wire.manual || wire.bends?.length > 0;
  d.wires.forEach((wire, i) => { if (manual(wire)) place(wire, i); });
  d.wires.forEach((wire, i) => { if (!manual(wire)) place(wire, i); });
  return result;
}

function route(d, wire) {
  const index = d.wires.indexOf(wire);
  return index === -1 ? routes({...d, wires: [...d.wires, wire]}).at(-1) : routes(d)[index];
}

function visiblePaths(routes) {
  const horizontal = new Map();
  routes.forEach((points, wire) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (a.y !== b.y) continue;
      if (!horizontal.has(a.y)) horizontal.set(a.y, []);
      horizontal.get(a.y).push({...segment(a, b), wire});
    }
  });
  const rows = [...horizontal.keys()].sort((a, b) => a - b);
  return routes.map((points, wire) => {
    let result = points.length ? 'M' + points[0].x + ' ' + points[0].y : '';
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (a.x === b.x) {
        const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
        const breaks = [];
        let left = 0, right = rows.length;
        while (left < right) {
          const middle = Math.floor((left + right) / 2);
          if (rows[middle] <= lo + 5) left = middle + 1;
          else right = middle;
        }
        for (let j = left; j < rows.length && rows[j] < hi - 5; j++) {
          const y = rows[j];
          if (horizontal.get(y).some(track => track.wire !== wire && track.lo < a.x && a.x < track.hi)) {
            const last = breaks.at(-1);
            if (last && y - 4 <= last[1]) last[1] = y + 4;
            else breaks.push([y - 4, y + 4]);
          }
        }
        if (a.y > b.y) breaks.reverse().forEach(gap => gap.reverse());
        for (const [before, after] of breaks) result += 'L' + a.x + ' ' + before + 'M' + a.x + ' ' + after;
      }
      result += 'L' + b.x + ' ' + b.y;
    }
    return result;
  });
}

const path=pts=>pts.map((p,i)=>`${i?'L':'M'}${p.x} ${p.y}`).join('');

const rgb = hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
function luminance(channels) {
  const [red, green, blue] = channels.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function darkCanvasColors(background) {
  const minimum = (luminance(rgb(background)) + 0.05) * 4.5 - 0.05;
  const cache = new Map();
  return color => {
    if (cache.has(color)) return cache.get(color);
    const original = rgb(color);
    let result = color;
    if (luminance(original) < minimum) {
      // Mix toward white only as far as necessary for readable strokes and labels.
      const mix = amount => original.map(value => Math.round(value + (255 - value) * amount / 255));
      let low = 0, high = 255;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (luminance(mix(mid)) >= minimum) high = mid;
        else low = mid + 1;
      }
      result = '#' + mix(high).map(value => value.toString(16).padStart(2, '0')).join('');
    }
    if (cache.size >= 4096) cache.clear();
    cache.set(color, result);
    return result;
  };
}

function drawPart(p, {printing=false, selected=false, palette, displayColor, reading} = {}) {
  const o = partOrigin(p), r = rect(p);
  const led = p.color ?? '#bd2c43';
  const color = printing ? '#000' : p.kind === 'led' ? displayColor?.(led) ?? led : palette?.ink ?? '#172a32';
  const accent = palette?.accent ?? '#008373';
  const paper = palette?.part ?? 'white';
  const flagged = reading?.warning || reading?.closed;
  const brightness = reading?.led ? Math.min(1, Math.max(0, reading.led / .008)) : 0;
  let out = `<g data-part="${esc(p.id)}" class="part" transform="translate(${o.x} ${o.y})" color="${esc(color)}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"${reading?.unsupported ? ' opacity=".4"' : ''}>`;
  if (flagged) out += `<rect x="${r.x-o.x-7}" y="${r.y-o.y-7}" width="${r.w+14}" height="${r.h+14}" rx="5" stroke="${reading.warning ? '#a65700' : '#008373'}" stroke-width="2.5"/>`;
  if (!printing && p.kind === 'junction') {
    out += `<circle r="10" fill="transparent" stroke="${selected ? accent : 'none'}" stroke-dasharray="3 2"/>`;
  } else if (!printing) {
    out += `<rect x="${r.x-o.x-10}" y="${r.y-o.y-10}" width="${r.w+20}" height="${r.h+20}" rx="5" fill="${selected ? palette?.selected ?? '#e1f3ed' : 'transparent'}" stroke="${selected ? accent : 'none'}" stroke-dasharray="4 3"/>`;
  }

  if (p.kind === 'pi') {
    const h = piHeight(p);
    out += `<rect x="-80" y="${-h/2}" width="160" height="${h}" fill="${paper}"/>` + txt('GPIO',-24,-h/2+25,'middle',15);
    if (!p.hideName) out += txt(p.name,0,-h/2-8,'middle',15);
    for (const pin of localPorts(p)) {
      out += `<path d="M-70 ${pin.y-13}H38L58 ${pin.y}L38 ${pin.y+13}H-70Z"/>` +
        line(58,pin.y,80,pin.y) + txt(pin.label,-10,pin.y+5,'middle',14);
      if (!p.hideValue) out += txt(pin.detail,91,pin.y-7,'start',12);
    }
  } else {
    out += `<g transform="rotate(${p.rotation})">`;
    if (p.symbol) {
      out += p.symbol.shapes.map(shapeMarkup).join('');
    } else if (template(p.kind)?.glyph==='block'||blockLabels[p.kind]) {
      out += drawCatalogBlock(p,paper);
    } else if (moduleKind(p.kind)) {
      const h = Math.max(60, Math.ceil(p.pins.length/2)*25+20);
      out += `<rect x="-40" y="${-h/2}" width="80" height="${h}" fill="${paper}"/>`;
      for (const pin of localPorts(p)) {
        out += line(pin.x,pin.y,pin.x<0?-40:40,pin.y) + txt(pin.label,pin.x<0?-35:35,pin.y-4,pin.x<0?'start':'end',10);
      }
    } else {
      if (p.kind === 'led' && !printing) out += `<path d="M-16 -18L16 0L-16 18Z" fill="currentColor" fill-opacity="${reading ? .05 + brightness * .9 : .2}" stroke="none"/>`;
      if(p.kind==='lamp'&&reading?.lamp!==undefined&&!printing)out+=`<circle r="21" fill="#f4bd38" fill-opacity="${Math.max(0,Math.min(1,reading.lamp))}" stroke="none"/>`;
      out += `<g class="part-symbol">${reading?contactBody(p.kind,!!reading.closed):body(p.kind)}</g>`;
      if (p.kind === 'resistor' && !p.hideValue && p.value) {
        const length = Array.from(p.value).length;
        const fit = length > 8 ? ' textLength="49" lengthAdjust="spacingAndGlyphs"' : '';
        out += `<text transform="rotate(${p.rotation >= 180 ? 180 : 0})" y="3.5" text-anchor="middle" font-size="10.5" fill="currentColor" stroke="none"${fit}>${esc(p.value)}</text>`;
      }
    }
    out += '</g>';

    if (!['junction','ground'].includes(p.kind)) {
      const vertical = p.rotation % 180 !== 0;
      const halfWidth = p.kind === 'resistor' && vertical ? 10 : p.x-r.x;
      const top = p.kind === 'resistor' && !vertical ? -10 : r.y-p.y;
      const labels = [!p.hideName ? p.name : '', p.kind !== 'resistor' && !p.hideValue ? p.value : ''].filter(Boolean);
      labels.forEach((label, i) => {
        const y = vertical ? (i-(labels.length-1)/2)*14+4 : top-6-(labels.length-1-i)*14;
        out += txt(label,vertical?-halfWidth-7:0,y,vertical?'end':'middle',12);
      });
    }
  }
  if (!printing) for (const pin of ports(p)) {
    out += `<circle data-pin="${esc(pin.key)}" data-owner="${esc(p.id)}" cx="${pin.x-o.x}" cy="${pin.y-o.y}" r="5" fill="${paper}" stroke="${accent}" stroke-width="2"><title>${esc(pin.detail ? pin.label+' · '+pin.detail : pin.label)}</title></circle>`;
  }
  if (reading?.measurement && p.kind !== 'junction') {
    const {voltage, current,terminals,voltageTerminals,currentTerminal} = reading.measurement;
    out += txt(`${voltage.toFixed(2)} V · ${(current * 1000).toFixed(2)} mA`+(terminals?.length>2?` (${voltageTerminals.join('–')} / I${currentTerminal})`:''), 0, r.y + r.h - o.y + 20, 'middle', 12);
  }
  if(!printing&&reading?.measurement)out+=deviceMarkup(p,reading.measurement);
  return out+'</g>';
}
function bounds(d,routes=[]){let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;function add(a,b){x=Math.min(x,a);y=Math.min(y,b);X=Math.max(X,a);Y=Math.max(Y,b)}for(let p of d.parts){let r=rect(p);add(r.x-130,r.y-75);add(r.x+r.w+170,r.y+r.h+75)}for(let r of routes)for(let p of r)add(p.x,p.y);return isFinite(x)?{x:x-20,y:y-20,w:X-x+40,h:Y-y+40}:{x:0,y:0,w:900,h:650};}
function svg(d, opts = {}) {
  const printing = !!opts.printing;
  const palette = printing ? null : opts.palette;
  const displayColor = palette?.displayColor;
  const paths = opts.routes ?? routes(d);
  const visible = visiblePaths(paths);
  const boundsOfDrawing = opts.box ?? bounds(d, paths);
  let content = d.wires.map((wire, index) => {
    const active = !printing && opts.selected === wire.id;
    const color = printing ? '#000' : esc(displayColor?.(wire.color) ?? wire.color);
    const width = active ? 3.2 : 1.6;
    return `<path d="${visible[index]}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round"${printing ? '' : ' pointer-events="none"'}/>`;
  }).join('');
  if (!printing && !opts.standalone) {
    content += paths.map((points, wireIndex) => points.slice(1).map((p, index) =>
      samePoint(p, points[index]) ? '' : `<path class="wire-hit" data-wire="${esc(d.wires[wireIndex].id)}" data-segment="${index}" data-axis="${points[index].x === p.x ? 'x' : 'y'}" d="${path([points[index], p])}" vector-effect="non-scaling-stroke"/>`).join('')).join('');
  }
  content += d.parts.map(p => drawPart(p, {printing, selected: opts.selected === p.id, palette, displayColor,
    reading: opts.readings?.get(p.id)})).join('');
  const links = new Map();
  for (const wire of d.wires) for (const terminal of [wire.a, wire.b]) {
    const key = terminal.part + ':' + terminal.pin;
    links.set(key, {terminal, count: (links.get(key)?.count ?? 0) + 1});
  }
  for (const {terminal, count} of links.values()) {
    const p = endpoint(d, terminal);
    if (p && count > 1) content += `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${palette?.ink ?? '#000'}" pointer-events="none"/>`;
  }
  if (!printing && opts.selected) {
    const points = paths[d.wires.findIndex(wire => wire.id === opts.selected)] ?? [];
    const r = opts.handleRadius ?? 5;
    content += points.slice(1, -1).map((p, index) =>
      `<circle class="wire-corner" data-wire="${esc(opts.selected)}" data-corner="${index + 1}" cx="${p.x}" cy="${p.y}" r="${r}" vector-effect="non-scaling-stroke"/>`).join('');
  }
  if (opts.content) return content;
  const {x, y, w, h} = boundsOfDrawing;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(w)}" height="${Math.ceil(h)}" viewBox="${x} ${y} ${w} ${h}" style="background:white;font-family:Georgia,'Times New Roman',serif"><title>${esc(d.title || translate('Schaltplan'))}</title>${content}</svg>`;
}
function blankProject(withPi=true) {
  if(!withPi)return {version:2,title:translate('Neuer Schaltplan'),parts:[],wires:[]};
  const pi = make('pi', 260, 460);
  pi.piPins = Array.from({length:40}, (_, index) => index + 1);
  return {version:2, title:translate('Neuer Schaltplan'), parts:[pi], wires:[]};
}

function tourExample() {
  const pi = make('pi', 260, 460);
  pi.piPins = [11, 13, 15, 16, 25];
  const parts = [pi], wires = [];
  const signal = '#246e97', ground = '#374953';
  const wire = (a, ap, b, bp, color, bends = []) => wires.push({
    id:id(), a:{part:a.id, pin:String(ap)}, b:{part:b.id, pin:String(bp)}, color, manual:true, bends,
  });
  const colors = [
    ['Rot', '#bd2c43', 11, 260],
    ['Gelb', '#a77312', 13, 360],
    ['Grün', '#087953', 15, 460],
  ];
  let previous;
  for (const [label, color, pin, y] of colors) {
    const resistor = make('resistor', 540, y);
    resistor.value = '330 Ω';
    resistor.hideName = true;
    const led = make('led', 720, y);
    led.color = color;
    led.value = translate(label);
    const junction = make('junction', 880, y);
    parts.push(resistor, led, junction);
    wire(pi,pin,resistor,0,signal);
    wire(resistor,1,led,0,signal);
    wire(led,1,junction,0,ground);
    if (previous) wire(previous,0,junction,0,ground);
    previous = junction;
  }
  const button = make('button', 630, 560);
  button.name = translate('Fußgängertaster');
  const returnNode = make('junction', 880, 560);
  parts.push(button, returnNode);
  wire(pi,16,button,0,signal);
  wire(button,1,returnNode,0,ground);
  wire(previous,0,returnNode,0,ground);
  wire(returnNode,0,pi,25,ground,[{x:880,y:660}]);
  return {version:2, title:translate('Beispiel: Ampel mit Fußgängertaster'), parts, wires};
}

function motorExample(){
  const battery=make('battery',300,260),motor=make('motor',650,450);battery.value='6 V';battery.name=translate('Battery');
  const wire=(a,ap,b,bp,bends)=>({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',manual:true,bends});
  return {version:2,title:translate('Motor startup'),parts:[battery,motor],wires:[wire(battery,0,motor,0,[{x:200,y:260},{x:200,y:140},{x:550,y:140},{x:550,y:450}]),wire(motor,1,battery,1,[{x:800,y:450},{x:800,y:640},{x:400,y:640},{x:400,y:260}])],simulation:{version:1,code:'',analysis:'transient',traceOptions:{duration:1,samples:501,initial:true,parts:[motor.id]}}};
}
function counterExample(){
  const clock=make('clock',300,300),counter=make('counter',700,380),ground=make('ground',500,600);
  clock.value='100 Hz';clock.parameters={delay:.002};
  const wire=(a,ap,b,bp)=>({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',bends:[]});
  return {version:2,title:translate('Clock and counter'),parts:[clock,counter,ground],wires:[wire(clock,0,counter,0),wire(clock,1,ground,0),wire(counter,1,ground,0)],simulation:{version:1,code:'',analysis:'transient',traceOptions:{duration:.05,samples:501,initial:true,parts:[counter.id]}}};
}
function busExample(){
  const pi=make('pi',220,380),temp=make('tempSensor',650,260),oled=make('oled',1000,500);pi.piPins=[1,3,5,6];temp.parameters={temperature:25};
  const wires=[];const wire=(a,ap,b,bp)=>wires.push({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',bends:[]});
  for(const device of [temp,oled])for(const [physical,slot] of [[1,0],[6,1],[3,2],[5,3]])wire(pi,physical,device,slot);
  wire(pi,6,temp,5);
  const code=`from smbus2 import SMBus, i2c_msg
from time import sleep

with SMBus(1) as bus:
    sleep(0.05)
    raw = bus.read_i2c_block_data(0x48, 0, 2)
    value = int.from_bytes(bytes(raw), 'big', signed=True) / 256
    print('Temperature:', value, 'C')
    bus.i2c_rdwr(i2c_msg.write(0x3c, [0, 0x20, 0, 0x21, 0, 127, 0x22, 0, 7, 0xaf]))
    image = [0] * 1024
    font = {'P':[127,9,9,9,6], 'I':[0,65,127,65,0], 'W':[63,64,56,64,63], 'R':[127,9,25,41,70], 'E':[127,73,73,73,65]}
    for index, letter in enumerate('PIWIRE'):
        for column, bits in enumerate(font[letter]):
            for row in range(7):
                if bits & (1 << row):
                    for dx in range(2):
                        for dy in range(2):
                            x, y = 25 + index*12 + column*2 + dx, 20 + row*2 + dy
                            image[(y//8)*128+x] |= 1 << (y%8)
    bus.i2c_rdwr(i2c_msg.write(0x3c, [0x40] + image))
    print('OLED: PIWIRE')
`;
  return {version:2,title:translate('Temperature and OLED over I²C'),parts:[pi,temp,oled],wires,simulation:{version:1,code,analysis:'python'}};
}
function adcExample(){
  const pi=make('pi',220,400),adc=make('adc',750,350),pot=make('pot',500,650);pi.piPins=[1,6,19,21,23,24];pot.parameters={position:50};
  const wires=[];const wire=(a,ap,b,bp)=>wires.push({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',bends:[]});
  for(const [physical,slot] of [[1,0],[1,1],[6,2],[6,7],[19,5],[21,4],[23,3],[24,6]])wire(pi,physical,adc,slot);
  wire(pi,1,pot,0);wire(pi,6,pot,1);wire(pot,2,adc,8);
  return {version:2,title:translate('Potentiometer with MCP3008'),parts:[pi,adc,pot],wires,simulation:{version:1,analysis:'python',code:"from gpiozero import MCP3008\n\nwith MCP3008(channel=0) as adc:\n    print('ADC CH0:', adc.raw_value, '/ 1023')\n    print('Normalized:', round(adc.value, 3))\n"}};
}
function rcExample(){
  const battery=make('battery',300,260),r=make('resistor',600,260),c=make('capacitor',600,500);
  battery.name=translate('Battery');battery.value='5 V';r.value='1 kΩ';c.value='10 µF';c.parameters={initialVoltage:0,ratedVoltage:16};
  const wire=(a,ap,b,bp,bends=[])=>({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',manual:true,bends});
  return {version:2,title:translate('RC charging'),parts:[battery,r,c],wires:[
    wire(battery,0,r,0,[{x:200,y:260},{x:200,y:140},{x:500,y:140},{x:500,y:260}]),
    wire(r,1,c,0,[{x:760,y:260},{x:760,y:400},{x:500,y:400},{x:500,y:500}]),
    wire(c,1,battery,1,[{x:760,y:500},{x:760,y:640},{x:400,y:640},{x:400,y:260}]),
  ],simulation:{version:1,code:'',analysis:'transient',traceOptions:{duration:.05,samples:501,initial:true,parts:[c.id]}}};
}
function transistorExample() {
  const source=make('battery',240,240),pot=make('pot',500,240),base=make('resistor',760,400),q=make('npn',1020,400),load=make('resistor',880,160),led=make('led',1120,160);
  source.name=translate('Battery');source.value='5 V';pot.name=translate('Base control');pot.value='10 kΩ';pot.parameters={position:75};pot.rotation=180;
  base.name=translate('Base resistor');base.value='10 kΩ';q.name=translate('Generic NPN');q.value='';
  load.value='330 Ω';led.name='LED';led.value='';led.color='#c72b43';
  const wires=[];
  const wire=(a,ap,b,bp,bends=[])=>wires.push({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#263238',manual:true,bends});
  wire(source,0,pot,0,[{x:160,y:240},{x:160,y:80},{x:620,y:80},{x:620,y:240}]);
  wire(pot,0,load,0,[{x:620,y:240},{x:620,y:80},{x:800,y:80},{x:800,y:160}]);
  wire(load,1,led,0);wire(led,1,q,1,[{x:1220,y:160},{x:1220,y:300},{x:1040,y:300}]);
  wire(pot,2,base,0,[{x:500,y:400}]);wire(base,1,q,0);
  wire(source,1,pot,1,[{x:320,y:240},{x:320,y:580},{x:380,y:580},{x:380,y:240}]);
  wire(pot,1,q,2,[{x:380,y:240},{x:380,y:580},{x:1040,y:580}]);
  return {version:2,title:translate('Potentiometer and transistor'),parts:[source,pot,base,q,load,led],wires,simulation:{version:1,code:''}};
}
function lampExample() {
  const battery=make('battery',300,260), contact=make('switch',600,260), lamp=make('lamp',600,500);
  battery.value='6 V';battery.name=translate('Battery · 6 V');
  contact.name=translate('Light switch');lamp.name=translate('Lamp · 6 V / 1 W');lamp.value='6 V';lamp.parameters={ratedPower:1};
  const connect=(a,ap,b,bp,bends=[])=>({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',bends,manual:true});
  return {version:2,title:translate('Battery, switch and lamp'),parts:[battery,contact,lamp],wires:[
    connect(battery,0,contact,0,[{x:250,y:140},{x:550,y:140}]),
    connect(contact,1,lamp,0,[{x:760,y:260},{x:760,y:400},{x:550,y:400}]),
    connect(lamp,1,battery,1,[{x:760,y:500},{x:760,y:640},{x:350,y:640}]),
  ],simulation:{version:1,code:''}};
}

function example(){let pi=make('pi',260,370),r=make('resistor',650,420),l=make('led',650,520);r.rotation=l.rotation=90;let wire=(a,ap,b,bp)=>({id:id(),a:{part:a.id,pin:String(ap)},b:{part:b.id,pin:String(bp)},color:'#23323b',bends:[]});return{version:2,title:translate('LED am Raspberry Pi'),parts:[pi,r,l],wires:[wire(pi,11,r,0),wire(r,1,l,0),wire(l,1,pi,25)]};}
function validateSimulationSettings(settings){
  if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Invalid simulation program');
  if(settings.analysis!==undefined&&!['dc','python','transient'].includes(settings.analysis))throw Error('Invalid simulation analysis');
  const o=settings.traceOptions;if(o===undefined)return;
  if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!['duration','samples','initial','parts','switches'].includes(k)))throw Error('Invalid time-domain options');
  if(o.duration!==undefined&&(!Number.isFinite(o.duration)||o.duration<1e-9||o.duration>1000)||o.samples!==undefined&&(!Number.isInteger(o.samples)||o.samples<2||o.samples>2001)||o.initial!==undefined&&typeof o.initial!=='boolean')throw Error('Invalid time-domain options');
  if(o.parts!==undefined&&(!Array.isArray(o.parts)||!o.parts.length||o.parts.length>8||new Set(o.parts).size!==o.parts.length||o.parts.some(p=>typeof p!=='string'||p.length>200)))throw Error('Invalid trace components');
  if(o.switches!==undefined&&(!o.switches||typeof o.switches!=='object'||Array.isArray(o.switches)||Object.keys(o.switches).length>200||Object.entries(o.switches).some(([k,v])=>k.length>200||typeof v!=='boolean')))throw Error('Invalid contact initial states');
}
function importDoc(raw){let d=structuredClone(raw);if(d.version===1){let map={Pi:'pi',R:'resistor',LED:'led','⊗':'lamp',SW:'switch',C:'capacitor',D:'diode',Q:'npn',K:'relay',M:'motor',BZ:'buzzer',BAT:'battery',PS:'supply',GND:'ground','●':'junction',IC:'custom',F:'fuse',J:'connector'};d.parts=d.parts.map(p=>({...make(map[p.symbol]||'custom',p.x+100,p.y+70),id:p.id,name:p.name,value:p.value,pins:p.symbol==='Pi'?[]:p.pins,piPins:p.symbol==='Pi'?Array.from({length:40},(_,i)=>i+1):[]}));d.wires=d.wires.map(w=>({...w,color:'#263238',bends:[],a:{...w.a,pin:String(w.a.pin+(d.parts.find(p=>p.id===w.a.part)?.kind==='pi'?1:0))},b:{...w.b,pin:String(w.b.pin+(d.parts.find(p=>p.id===w.b.part)?.kind==='pi'?1:0))}}));d.version=2;d.title=translate('Importierter Schaltplan');}
if(d.simulation!==undefined)validateSimulationSettings(d.simulation);
if(d.simulation!==undefined && (!d.simulation||d.simulation.version!==1||typeof d.simulation.code!=='string'||d.simulation.code.length>200000))throw Error('Invalid simulation program');
if(d.version!==2||!Array.isArray(d.parts)||!Array.isArray(d.wires)||d.parts.length>200||d.wires.length>2000||typeof d.title!=='string'||d.title.length>200)throw Error(translate('Ungültiges oder zu großes Projekt.'));let ids=new Set();for(let p of d.parts){if(typeof p.id!=='string'||ids.has(p.id)||!catalog.some(t=>t.kind===p.kind)||![p.x,p.y].every(n=>Number.isFinite(n)&&Math.abs(n)<20000)||![0,90,180,270].includes(p.rotation)||typeof p.name!=='string'||p.name.length>200||typeof p.value!=='string'||p.value.length>500||!Array.isArray(p.pins)||p.pins.length>40||p.pins.some(s=>typeof s!=='string'||s.length>80))throw Error(translate('Ungültiges Bauteil.'));ids.add(p.id);if (p.color !== undefined && !hexColor(p.color) || ['hideName','hideValue'].some(key => p[key] !== undefined && typeof p[key] !== 'boolean')) throw Error(translate('Ungültiges Bauteil.'));
validateParameters(p);
if(p.simulationModel!==undefined&&(!simulationModels.includes(p.simulationModel)||p.kind!=='custom'||p.pins.length!==2))throw Error('Invalid simulation model');
if (p.symbol !== undefined) {
  const symbol = readSymbol(p.symbol);
  if (p.kind !== 'custom' || symbol.pins.length !== p.pins.length ||
      symbol.pins.some((pin,i) => pin.label !== p.pins[i])) throw Error(translate('Ungültiges Symbol.'));
  p.symbol = symbol;
}
if(p.kind==='pi'&&(!Array.isArray(p.piPins)||!p.piPins.length||new Set(p.piPins).size!==p.piPins.length||p.piPins.some(n=>!Number.isInteger(n)||n<1||n>40)))throw Error(translate('Ungültige GPIO-Auswahl.'));if(p.kind!=='pi'&&!moduleKind(p.kind)&&p.pins.length!==catalog.find(t=>t.kind===p.kind).pins.length)throw Error(translate('Falsche Anzahl an Anschlüssen.'));if(moduleKind(p.kind)&&!p.symbol&&!p.pins.length)throw Error(translate('Mindestens ein Anschluss erforderlich.'));}ids=new Set();for(let w of d.wires){if(typeof w.id!=='string'||ids.has(w.id)||!w.a||!w.b||!endpoint(d,w.a)||!endpoint(d,w.b)||(w.manual!==undefined&&typeof w.manual!=='boolean')||!Array.isArray(w.bends)||w.bends.length>1000||w.bends.some(p=>![p.x,p.y].every(n=>Number.isFinite(n)&&Math.abs(n)<20000))||!/^#[0-9a-f]{6}$/i.test(w.color))throw Error(translate('Ungültige Leitung.'));ids.add(w.id);}return d;}
const api={motorExample,counterExample,busExample,adcExample,deviceMarkup,contactBody,rcExample,transistorExample,lampExample,categories,template,parametersFor,validateParameters,simulationInfo,simulationModels,GRID_SIZE,grid,readSymbol,shapeMarkup,symbolSVG,makeSymbol,pins,catalog,esc,id,body,icon,make,piHeight,moduleKind,ports,endpoint,rect,route,routes,path,orthogonal,sameEnd,samePoint,moveSegment,moveCorner,splitPoint,splitWire,selfOverlap,overlapLength,darkCanvasColors,drawPart,bounds,svg,blankProject,tourExample,example,importDoc};if(typeof module!=='undefined')module.exports=api;root.PiWire=api;
})(typeof window==='undefined'?globalThis:window);

