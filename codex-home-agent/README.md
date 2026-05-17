# Codex Home Agent Add-on

Home Assistant-side bridge service for the Android app.

Responsibilities:

- Run on the always-on Home Assistant server.
- Launch or connect to `codex app-server`.
- Expose a private bridge API for the Android app or Home Assistant proxy integration.
- Talk to Home Assistant through official REST/WebSocket APIs.
- Enforce action safety policy before calling Home Assistant services.

The bridge should keep `codex app-server` local-only. Do not expose app-server directly to the internet.
