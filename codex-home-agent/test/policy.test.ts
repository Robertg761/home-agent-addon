import { describe, expect, it } from "vitest";
import { evaluateServiceCall } from "../src/policy.js";

describe("evaluateServiceCall", () => {
  it("allows low-risk targeted light calls", () => {
    expect(
      evaluateServiceCall({
        domain: "light",
        service: "turn_off",
        target: { entity_id: "light.living_room" }
      })
    ).toMatchObject({
      decision: "allow",
      risk: "low"
    });
  });

  it("requires approval for locks", () => {
    expect(
      evaluateServiceCall({
        domain: "lock",
        service: "unlock",
        target: { entity_id: "lock.front_door" }
      })
    ).toMatchObject({
      decision: "approval_required",
      risk: "high"
    });
  });

  it("denies administrative domains", () => {
    expect(
      evaluateServiceCall({
        domain: "homeassistant",
        service: "restart",
        target: { entity_id: "all" }
      })
    ).toMatchObject({
      decision: "deny",
      risk: "high"
    });
  });

  it("denies targetless calls unless open mode is enabled", () => {
    expect(
      evaluateServiceCall({
        domain: "light",
        service: "turn_off"
      })
    ).toMatchObject({
      decision: "deny"
    });

    expect(
      evaluateServiceCall(
        {
          domain: "light",
          service: "turn_off"
        },
        "open"
      )
    ).toMatchObject({
      decision: "approval_required"
    });
  });

  it("denies unclassified calls in strict mode", () => {
    expect(
      evaluateServiceCall(
        {
          domain: "button",
          service: "press",
          target: { entity_id: "button.restart_router" }
        },
        "strict"
      )
    ).toMatchObject({
      decision: "deny"
    });
  });
});
