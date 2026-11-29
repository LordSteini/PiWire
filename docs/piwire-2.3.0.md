# PiWire 2.3.0 — GPIO and DC simulation

PiWire now lets you test a drawn GPIO circuit with your own Python program. Switch between **Draw** and **Simulation**, run code, press buttons in the drawing and see LEDs and electrical readings respond.

- Bundled Python/ngspice for offline operation; no separate runtime installation.
- Real GPIO Zero with a virtual pin factory and an RPi.GPIO compatibility adapter.
- Code saved in projects, UTF-8 Python import/export, example programs, line numbers and source-line error feedback.
- Live GPIO mode/level/voltage table and component voltage/current/power measurements.
- Generic DC models for resistors, LEDs, diodes, switches, power sources and meters.
- Simple overload warnings and visible indications for unsupported components.
- Shared simulation service for the native macOS app and Windows/Linux desktop apps.

This is a deliberately scoped GPIO/DC release. It does not claim full Raspberry Pi OS emulation, arbitrary GPIO-library compatibility, I²C/SPI/UART peripherals or time-domain simulation. PWM is represented by average voltage. See the [simulation guide](simulation.md) for supported APIs, models and accuracy limits.

The existing drawing, custom symbol, project, PDF and SVG workflows remain available. Existing version-2 project files can still be opened; projects may now also contain Python code and custom symbol model selections.

Validation covers real electrical measurements, the bundled traffic-light code, input callbacks, GPIO numbering, PWM averages, errors, code persistence, infinite-loop termination and application-package dependency checks. Release-candidate installers are prepared separately after these checks pass.
