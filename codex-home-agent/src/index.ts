import { CodexAgentRuntime, MockAgentRuntime } from "./agentRuntime.js";
import { CodexAppServerClient } from "./codexAppServerClient.js";
import { loadConfig } from "./config.js";
import { HomeAssistantClient } from "./homeAssistantClient.js";
import { buildServer } from "./server.js";

const config = loadConfig();
const homeAssistant = new HomeAssistantClient(config.homeAssistantUrl, config.homeAssistantToken);
const runtime = config.codexEnabled
  ? new CodexAgentRuntime(
      new CodexAppServerClient({
        command: config.codexCommand,
        codexHome: config.codexHome
      }),
      config
    )
  : new MockAgentRuntime();

const app = await buildServer({ config, homeAssistant, runtime });

await app.listen({ host: config.host, port: config.port });

if (!config.bridgeToken) {
  app.log.warn("BRIDGE_TOKEN/add-on bridge_token is not configured. Do not expose this bridge outside local development.");
}

app.log.info(`Codex Home Agent bridge listening on ${config.host}:${config.port}`);
