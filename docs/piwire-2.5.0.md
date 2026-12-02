# PiWire 2.5.0 — Electronics component catalog

The palette expands from 34 to **96 drawing templates**, organized into ten categories. Search by English or German name, component kind or terminal label, and filter by category.

New templates cover passive variants, additional semiconductors, sources, contacts, powered analog parts, digital logic, indicators and Raspberry Pi module interfaces. Each template has a category, terminal definition, property labels/units and an explicit current simulation status. The inspector supports range-checked additional drawing properties such as lamp power, wiper position and capacitor voltage rating.

Existing template terminal keys and positions are preserved. A powered op amp is a separate template, leaving existing three-pin op amps unchanged. Properties survive project save/load, duplication, undo/redo and MCP edits. New template kinds require PiWire 2.5.0 or later.

**Catalog, simulation hardening and complete catalog model coverage.** 87 templates have electrical models and eight have functional Python bus contracts. Active model parameters affect the electrical calculation; other extra drawing parameters remain stored-only. Exact individual IEC symbol references remain unverified. Functional module connections are not physical package pin numbering.

The release includes editor/catalog tests, a legacy terminal compatibility fixture and expanded packaged-editor checks for category/search behavior, parameter editing and both languages.

[Complete component inventory, compatibility and next milestones](component-catalog.md) · [User guide](user-guide.md)

## Simulation hardening

- Choose an empty electronics circuit or a Raspberry Pi project when starting a drawing.
- Run a pure DC circuit without Python. A bundled battery–switch–lamp example works without a Pi or an explicit ground symbol.
- Model a lamp using rated voltage and power, with visible brightness and an overpower warning.
- Block unsupported components and directly shorted sources; report unconnected terminals.
- Give isolated circuits separate numerical voltage references.
- Keep DC sessions interactive until Stop; Stop/Reset clears previous readings and disables contacts. Solver failures never leave stale or incomplete values displayed.

[Simulation behavior, limits and validation](simulation.md). Native time-domain traces and functional bus devices are included; see [contracts and limits](simulation-completion.md).

## Milestone 3a: additional DC models

Fifteen more catalog templates have generic DC models, bringing coverage to thirty. Potentiometer/light/temperature and transistor parameters now affect the circuit. Multi-terminal measurements expose per-terminal currents and total absorbed power. The bundled potentiometer–transistor example demonstrates a controlled LED. These models are generic, not vendor models inferred from labels. Native time-domain simulation, loads, logic and functional peripheral protocols are implemented in milestone 3. [Definitions and validation](dc-models.md).

## Milestone 3 completion

Native time-domain plots/cursor, reactive and dependent-source models, analog functions, motor/relay/fuse dynamics, logic and eight functional bus devices complete the predefined catalog. Five new bundled examples cover RC, motor, counter, I²C and ADC. Python and finite time-domain execution remain separate; bus transactions do not emulate serial waveforms. [Coverage, verification and model limitations](simulation-completion.md). This document describes development changes; it does not publish a release.
