# PiWire for coding agents

PiWire ships a local Model Context Protocol (MCP) server. Use it with Codex, Claude Code or another stdio client to draw and edit schematics, review PNG previews, export drawings and run the GPIO/DC simulator. A client starts its own server process, so work on saved projects continues while the PiWire window is closed.

## Connect a client

1. In PiWire, open **Settings → Coding Agents · MCP** and choose a project folder. Use a folder whose contents and Python programs you trust.
2. Select **Project access** and whether to allow Python execution, then select your client and choose **Copy configuration**. The generated setup defaults to read-only access and disables Python execution. For Codex or Claude Code, run the copied command in your terminal (PowerShell on Windows). Restart the client or start a new session. For another stdio client, paste the generated JSON into its MCP settings.
3. Ask the agent to list the PiWire workspace or read a project. Use `codex mcp list` or `claude mcp list` to check registration.

The generated commands take this form. Use the absolute command and arguments from your installation.

```sh
codex mcp add piwire -- "/path/to/bundled/node" "/path/to/mcp/server.mjs" --workspace "/path/to/projects" --read-only --no-python
claude mcp add --transport stdio piwire -- "/path/to/bundled/node" "/path/to/mcp/server.mjs" --workspace "/path/to/projects" --read-only --no-python
```

| Installation | Path to the MCP package |
| --- | --- |
| macOS | `/Applications/PiWire.app/Contents/Resources/mcp`. Use `runtime/darwin-arm64/node` on Apple Silicon or `runtime/darwin-x64/node` on Intel |
| Windows | `resources/app/mcp` inside the installation; use `runtime/win-x64/node.exe` |
| Linux DEB | `/opt/piwire/resources/app/mcp`. Use `runtime/linux-x64/node` |
| Linux AppImage | Use the AppImage itself as the command with `--appimage-extract-and-run --mcp --workspace "/path/to/projects"` |

Choose the project folder again when you want to configure a different workspace. The folder used by an existing agent connection stays the one in its launch arguments. Each setup is local to the computer that starts the server. To change the permissions of a saved-project connection, replace its client configuration and restart the connection. Hand-written launch commands use the restrictions supplied in their arguments.

## Work with a live editor

Open a project inside the configured folder, or start with an untitled schematic. Under **Settings → Coding Agents · MCP**, choose **Share open project**. Ask the agent to run `editor_status` and use the returned document ID. The agent can read unsaved work. Applying, undoing or saving edits requires **Edit** access. Starting Python requires the separate Python permission. Changing either setting ends the active live share. Edits are visible immediately and grouped into a single Undo step. To save an untitled schematic, use `editor_save` with a new relative `.piwire` path.

The editor shows a **Stop sharing live project** control while the project is shared. Switching documents, using Save As in the desktop app, changing the project folder or closing the app ends sharing. Files inside the workspace remain accessible through the agent's connection.

## Use the tools

| Tools | Purpose |
| --- | --- |
| `workspace_list`, `component_catalog` | Find project files, component templates, physical GPIO pins and simulation models |
| `project_read`, `project_geometry` | Read project data, its revision, terminal keys and routed segments |
| `project_create`, `project_apply` | Start from a Pi-header (`blank`), empty electronics (`circuit`), battery–lamp (`lamp`), LED or traffic-light template, copy a project, or apply a batch of schematic and program edits |
| `file_read`, `python_write`, `symbol_write` | Read, create or replace editable Python programs and custom symbols |
| `render`, `project_export`, `symbol_render` | Inspect an inline PNG or write an export to disk. A project can be cropped to an `area` in drawing coordinates. |
| `simulation_runtime`, `simulation_start`, `simulation_poll`, `simulation_switch`, `simulation_stop`, `simulation_reset` | Check the runtime, run a DC circuit or Python program, inspect the result, press or release switches and buttons, stop or reset |
| `editor_status`, `editor_save`, `editor_history` | Discover shared documents, explicitly save a live revision, undo or redo edits |

Use a target such as `{"path":"circuits/traffic.piwire"}` or `{"document":"<ID from editor_status>"}`. Paths use forward slashes and are relative to the workspace. Create files in existing directories. For a write or simulation start that takes a revision, use the revision from the current read. If PiWire reports `REVISION_CONFLICT`, read the latest version before retrying. For create-only Python and symbol writes, send `"revision": null`.

Use `project_apply` for operations such as `add_part`, `update_part`, `add_wire`, `split_wire`, `move_wire_segment`, `move_wire_corner`, `auto_route` or `set_program`. Use `project_geometry` to discover terminal keys and zero-based wire segment indices. Assign an ID when adding a part to reference it from later operations in the same batch.

For a simulation, set `mode` to `dc` or `python`. Python mode uses the embedded program by default. Supply `program` with a workspace-relative `.py` path to execute a standalone program. Poll for GPIO and measurements before rendering a simulation image with `"simulation": true`. For a momentary button, set `closed` to true to press it and false to release it. Python edits apply on the next start.

For example, ask an agent to create a traffic-light project, change a resistor to 470 Ω, start the embedded program, press the pedestrian button, confirm GPIO 17 is high and GPIO 22 is low, then attach the simulation PNG and save an A4 PDF.

## Workspace and Python permissions

The MCP file tools scope reads and writes to the selected folder and supported PiWire file types. Linked paths outside the workspace are unavailable. A live share is a separate, revocable grant for the current editor document. Starting a Python simulation explicitly runs the chosen program with your local user permissions and access to your machine. The workspace is the program's working directory, and Python execution has no filesystem sandbox. Read-only mode restricts the PiWire tools and does not limit programs run with Python execution enabled. Start only programs you trust.

See [GPIO and DC simulation](simulation.md) for the electrical models and supported GPIO APIs.

## Develop and test

Install Node.js and npm for a source build. PiWire packages stage a pinned Node.js runtime and locked MCP dependencies. Installed users can use the bundled server immediately.

```sh
npm ci --prefix Source/mcp
npm test --prefix Source/mcp
python3 Source/mcp/check_bundle.py Source/mcp
```

The source smoke check uses Node.js on PATH and PiWire's staged Python/ngspice runtime for the current architecture. To verify an installed bundle, pass the app or installation directory instead of `Source/mcp`.

If macOS code signing fails because a synced folder adds Finder metadata during a build, set `PIWIRE_MAC_BUILD_OUTPUT` to an unsynced local directory for the build and packaging commands.

DC sessions return `state: "running"` and `active: true` until explicitly stopped, so contacts remain interactive. Python completion still reports `completed`; the circuit stays active for inspection until Stop. Stop and Reset clear measurement data. Unsupported components reject `simulation_start` instead of producing partial results. The lamp model uses `value` as rated voltage and `parameters.ratedPower` in watts (default 1 W, including custom two-terminal lamp symbols).

The `transistor` project template creates a Pi-free potentiometer-controlled LED. New generic DC models use the same validated parameters as the editor. Multi-terminal measurements include `terminals` (currents positive into the device), `voltageTerminals`, and `currentTerminal`; `power` is the sum of all terminal powers. See [model definitions](dc-models.md).

## Time-domain and functional bus tools

`simulation_transient` accepts a target/revision and bounded options (`duration`, `samples`, `initial`, `parts`, `switches`); `simulation_trace_point` selects an index and returns all measurements from that time. `simulation_bus` accepts an I²C/SPI/UART transaction in an active DC/Python session, including a shared live document. Its request contains `protocol` and applicable `operation`, `bus`, `device`, `address`, `write`, `read`, `mode`, `speed`. Stop clears the session. Circuit templates include `rc`, `motor`, `logic`, `bus`, `adc`. [Model and API limits](simulation-completion.md).

`simulation_input` changes a whitelisted environment parameter in an active DC/Python session without editing the drawing. `simulation_trace_csv` returns sampled measurements as CSV, including after moving the cursor. Both support file targets and shared live documents. [Contracts, units and lifecycle](simulation-workflow.md).
