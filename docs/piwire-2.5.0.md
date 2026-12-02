# PiWire 2.5.0 — Electronics component catalog

The palette expands from 34 to **96 drawing templates**, organized into ten categories. Search by English or German name, component kind or terminal label, and filter by category.

New templates cover passive variants, additional semiconductors, sources, contacts, powered analog parts, digital logic, indicators and Raspberry Pi module interfaces. Each template has a category, terminal definition, property labels/units and an explicit current simulation status. The inspector supports range-checked additional drawing properties such as lamp power, wiper position and capacitor voltage rating.

Existing template terminal keys and positions are preserved. A powered op amp is a separate template, leaving existing three-pin op amps unchanged. Properties survive project save/load, duplication, undo/redo and MCP edits. New template kinds require PiWire 2.5.0 or later.

**This is the catalog milestone.** The 62 new templates are drawing-only. The fourteen existing built-in DC models remain supported; extra drawing parameters do not yet affect simulation. Exact individual IEC symbol references remain unverified. Functional module connections are not physical package pin numbering.

The release includes editor/catalog tests, a legacy terminal compatibility fixture and expanded packaged-editor checks for category/search behavior, parameter editing and both languages.

[Complete component inventory, compatibility and next milestones](component-catalog.md) · [User guide](user-guide.md)
