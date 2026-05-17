import { describe, expect, it, vi } from "vitest";
import { MockAgentRuntime } from "../src/agentRuntime.js";
import { buildServer } from "../src/server.js";
import type { BridgeConfig, ServiceCallRequest } from "../src/types.js";

const baseConfig: BridgeConfig = {
  host: "127.0.0.1",
  port: 0,
  bridgeToken: "token",
  homeAssistantUrl: "http://ha.local",
  homeAssistantToken: "ha-token",
  codexEnabled: false,
  codexCommand: "codex",
  codexHome: "/tmp/codex",
  model: "gpt-5.5",
  safetyMode: "balanced",
  logLevel: "error"
};

function fakeHomeAssistant() {
  return {
    health: vi.fn(async () => ({ ok: true })),
    getState: vi.fn(async (entityId: string) => ({ entity_id: entityId, state: "on", attributes: {} })),
    searchEntities: vi.fn(async () => []),
    callService: vi.fn(async (request: ServiceCallRequest) => [{ request, changed: true }])
  };
}

describe("bridge server", () => {
  it("requires bridge auth outside health", async () => {
    const app = await buildServer({
      config: baseConfig,
      homeAssistant: fakeHomeAssistant() as never,
      runtime: new MockAgentRuntime()
    });

    const response = await app.inject({ method: "POST", url: "/sessions" });
    expect(response.statusCode).toBe(401);

    await app.close();
  });

  it("creates sessions and accepts messages", async () => {
    const app = await buildServer({
      config: baseConfig,
      homeAssistant: fakeHomeAssistant() as never,
      runtime: new MockAgentRuntime()
    });

    const sessionResponse = await app.inject({
      method: "POST",
      url: "/sessions",
      headers: { authorization: "Bearer token" }
    });
    expect(sessionResponse.statusCode).toBe(200);
    const session = sessionResponse.json().session;

    const messageResponse = await app.inject({
      method: "POST",
      url: `/sessions/${session.id}/messages`,
      headers: { authorization: "Bearer token" },
      payload: { text: "check the kitchen lights" }
    });
    expect(messageResponse.statusCode).toBe(200);
    expect(messageResponse.json()).toEqual({ accepted: true });

    await app.close();
  });

  it("executes allowed service calls immediately", async () => {
    const homeAssistant = fakeHomeAssistant();
    const app = await buildServer({
      config: baseConfig,
      homeAssistant: homeAssistant as never,
      runtime: new MockAgentRuntime()
    });

    const response = await app.inject({
      method: "POST",
      url: "/ha/service-call",
      headers: { "x-bridge-token": "token" },
      payload: {
        domain: "light",
        service: "turn_off",
        target: { entity_id: "light.living_room" }
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().decision.decision).toBe("allow");
    expect(homeAssistant.callService).toHaveBeenCalledOnce();

    await app.close();
  });

  it("creates approval requests for risky service calls", async () => {
    const homeAssistant = fakeHomeAssistant();
    const app = await buildServer({
      config: baseConfig,
      homeAssistant: homeAssistant as never,
      runtime: new MockAgentRuntime()
    });

    const response = await app.inject({
      method: "POST",
      url: "/ha/service-call",
      headers: { "x-bridge-token": "token" },
      payload: {
        domain: "lock",
        service: "unlock",
        target: { entity_id: "lock.front_door" }
      }
    });

    expect(response.statusCode).toBe(202);
    const approval = response.json().approval;
    expect(approval.status).toBe("pending");
    expect(homeAssistant.callService).not.toHaveBeenCalled();

    const approved = await app.inject({
      method: "POST",
      url: `/approvals/${approval.id}`,
      headers: { "x-bridge-token": "token" },
      payload: { decision: "approve" }
    });

    expect(approved.statusCode).toBe(200);
    expect(approved.json().approval.status).toBe("approved");
    expect(homeAssistant.callService).toHaveBeenCalledOnce();

    await app.close();
  });
});
