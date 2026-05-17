import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const tempDirs: string[] = [];

function optionsPath(options: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "home-agent-config-"));
  tempDirs.push(dir);
  const path = join(dir, "options.json");
  writeFileSync(path, JSON.stringify(options));
  return path;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("loadConfig", () => {
  it("falls back to SUPERVISOR_TOKEN when optional Home Assistant token is blank", () => {
    const config = loadConfig({
      ADDON_OPTIONS_PATH: optionsPath({
        bridge_token: "bridge-token",
        home_assistant_url: "",
        home_assistant_token: ""
      }),
      SUPERVISOR_TOKEN: "supervisor-token"
    } as NodeJS.ProcessEnv);

    expect(config.homeAssistantUrl).toBe("http://supervisor/core");
    expect(config.homeAssistantToken).toBe("supervisor-token");
  });

  it("allows explicit Home Assistant URL and token overrides", () => {
    const config = loadConfig({
      ADDON_OPTIONS_PATH: optionsPath({
        home_assistant_url: " http://homeassistant.local:8123/ ",
        home_assistant_token: " llat-token "
      }),
      SUPERVISOR_TOKEN: "supervisor-token"
    } as NodeJS.ProcessEnv);

    expect(config.homeAssistantUrl).toBe("http://homeassistant.local:8123");
    expect(config.homeAssistantToken).toBe("llat-token");
  });
});
