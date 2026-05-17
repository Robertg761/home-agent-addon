import { existsSync, readFileSync } from "node:fs";
import type { BridgeConfig, SafetyMode } from "./types.js";

type AddonOptions = Partial<{
  bridge_token: string;
  model: string;
  codex_enabled: boolean;
  home_assistant_url: string;
  home_assistant_token: string;
  safety_mode: SafetyMode;
  log_level: BridgeConfig["logLevel"];
}>;

function readAddonOptions(path: string): AddonOptions {
  if (!existsSync(path)) {
    return {};
  }

  return JSON.parse(readFileSync(path, "utf8")) as AddonOptions;
}

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function safetyMode(value: string | undefined): SafetyMode {
  if (value === "strict" || value === "balanced" || value === "open") {
    return value;
  }
  return "balanced";
}

function logLevel(value: string | undefined): BridgeConfig["logLevel"] {
  if (value === "trace" || value === "debug" || value === "info" || value === "warn" || value === "error") {
    return value;
  }
  return "info";
}

function nonBlank(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BridgeConfig {
  const optionsPath = env.ADDON_OPTIONS_PATH ?? "/data/options.json";
  const options = readAddonOptions(optionsPath);
  const bridgeToken = nonBlank(env.BRIDGE_TOKEN) ?? nonBlank(options.bridge_token) ?? "";
  const homeAssistantUrl = nonBlank(env.HA_BASE_URL) ?? nonBlank(options.home_assistant_url) ?? "http://supervisor/core";
  const homeAssistantToken =
    nonBlank(env.HA_TOKEN) ?? nonBlank(options.home_assistant_token) ?? nonBlank(env.SUPERVISOR_TOKEN) ?? "";

  return {
    host: env.BRIDGE_HOST ?? "0.0.0.0",
    port: Number(env.BRIDGE_PORT ?? "8099"),
    bridgeToken: bridgeToken.trim() ? bridgeToken : null,
    homeAssistantUrl: homeAssistantUrl.replace(/\/+$/, ""),
    homeAssistantToken: homeAssistantToken.trim() ? homeAssistantToken : null,
    codexEnabled: boolFromEnv(env.CODEX_ENABLED, options.codex_enabled ?? false),
    codexCommand: env.CODEX_COMMAND ?? "codex",
    codexHome: env.CODEX_HOME ?? "/data/codex",
    model: env.CODEX_MODEL ?? options.model ?? "gpt-5.5",
    safetyMode: safetyMode(env.SAFETY_MODE ?? options.safety_mode),
    logLevel: logLevel(env.LOG_LEVEL ?? options.log_level)
  };
}
