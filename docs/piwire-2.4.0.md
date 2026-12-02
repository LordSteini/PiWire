# PiWire 2.4.0 — Coding agents and MCP

PiWire now includes a local Model Context Protocol (MCP) server for Codex, Claude Code and other stdio clients. In **Settings → Coding Agents · MCP**, choose a project folder and copy the configuration for your client.

- Create and edit schematics, custom symbols and Python programs while the desktop app is closed.
- Request inline PNG previews, export SVG or A4 PDF, and run GPIO or DC simulations with the bundled Python and ngspice runtimes.
- Share an open document to let an agent work with unsaved edits and the simulation shown in the editor. Revoke access from the editor at any time.
- Use the updated settings and native menus, dark appearance, and dot, tile or hidden drawing grid across all platforms.

The project folder scopes the MCP file tools. Starting a Python simulation runs the selected program with your local user permissions.

## Downloads

| Platform | Package |
| --- | --- |
| macOS 13+ (Apple Silicon and Intel) | Universal DMG |
| Windows 10/11 x64 | Per-user EXE installer |
| Linux desktop x86-64 (glibc 2.35+) | DEB or AppImage |

Use `SHA256SUMS.txt` to verify the downloads. The macOS app is ad-hoc signed and the Windows installer is unsigned.

[Set up the MCP server](https://github.com/LordSteini/PiWire/blob/v2.4.0/docs/mcp.md) · [User guide](https://github.com/LordSteini/PiWire/blob/v2.4.0/docs/user-guide.md)
