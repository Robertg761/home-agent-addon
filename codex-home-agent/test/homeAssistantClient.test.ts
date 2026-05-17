import { describe, expect, it, vi } from "vitest";
import { HomeAssistantClient } from "../src/homeAssistantClient.js";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init
  });
}

describe("HomeAssistantClient", () => {
  it("sends bearer auth and fetches state", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        entity_id: "light.living_room",
        state: "on",
        attributes: { friendly_name: "Living Room" }
      })
    );

    const client = new HomeAssistantClient("http://ha.local", "secret", fetchImpl as typeof fetch);
    const state = await client.getState("light.living_room");

    expect(state.state).toBe("on");
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://ha.local/api/states/light.living_room",
      expect.objectContaining({
        headers: expect.any(Headers)
      })
    );
    const headers = fetchImpl.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("authorization")).toBe("Bearer secret");
  });

  it("filters entities by query and domain", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse([
        { entity_id: "light.kitchen", state: "off", attributes: { friendly_name: "Kitchen Light" } },
        { entity_id: "switch.kitchen_fan", state: "off", attributes: { friendly_name: "Kitchen Fan" } },
        { entity_id: "light.hall", state: "on", attributes: { friendly_name: "Hall" } }
      ])
    );

    const client = new HomeAssistantClient("http://ha.local", "secret", fetchImpl as typeof fetch);
    const results = await client.searchEntities({ query: "kitchen", domain: "light" });

    expect(results.map((state) => state.entity_id)).toEqual(["light.kitchen"]);
  });

  it("merges target and data for service calls", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse([{ changed: true }]));
    const client = new HomeAssistantClient("http://ha.local", "secret", fetchImpl as typeof fetch);

    await client.callService({
      domain: "light",
      service: "turn_on",
      target: { entity_id: "light.desk" },
      data: { brightness: 120 }
    });

    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(body).toEqual({ entity_id: "light.desk", brightness: 120 });
  });
});
