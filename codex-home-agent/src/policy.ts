import type { PolicyDecision, SafetyMode, ServiceCallRequest } from "./types.js";

const LOW_RISK_DOMAINS = new Set(["light", "switch", "fan", "media_player", "climate"]);
const APPROVAL_DOMAINS = new Set(["lock", "cover", "alarm_control_panel", "vacuum", "scene", "script", "automation"]);
const DENIED_DOMAINS = new Set(["hassio", "homeassistant", "recorder", "logger", "system_log", "config"]);
const LOW_RISK_SERVICES = new Set([
  "turn_on",
  "turn_off",
  "toggle",
  "set_temperature",
  "set_hvac_mode",
  "media_play",
  "media_pause",
  "media_stop",
  "volume_set",
  "volume_up",
  "volume_down"
]);

export function evaluateServiceCall(request: ServiceCallRequest, safetyMode: SafetyMode = "balanced"): PolicyDecision {
  const domain = normalize(request.domain);
  const service = normalize(request.service);

  if (!domain || !service) {
    return deny("Service calls must include a domain and service.");
  }

  if (DENIED_DOMAINS.has(domain)) {
    return deny(`Administrative Home Assistant domain '${domain}' is blocked by bridge policy.`);
  }

  if (!request.target || Object.keys(request.target).length === 0) {
    return safetyMode === "open"
      ? approval("Service call has no explicit target.", "medium")
      : deny("Service calls must include an explicit target.");
  }

  if (safetyMode === "open" && !DENIED_DOMAINS.has(domain)) {
    return allow("Open safety mode allows non-administrative Home Assistant service calls.");
  }

  if (LOW_RISK_DOMAINS.has(domain) && LOW_RISK_SERVICES.has(service)) {
    return allow(`Low-risk ${domain}.${service} call is allowed.`);
  }

  if (APPROVAL_DOMAINS.has(domain)) {
    return approval(`${domain}.${service} can affect security, access, routines, or moving hardware.`, "high");
  }

  if (safetyMode === "strict") {
    return deny(`Strict safety mode blocks unclassified ${domain}.${service}.`);
  }

  return approval(`Unclassified ${domain}.${service} requires phone approval.`, "medium");
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function allow(reason: string): PolicyDecision {
  return { decision: "allow", reason, risk: "low" };
}

function approval(reason: string, risk: "medium" | "high"): PolicyDecision {
  return { decision: "approval_required", reason, risk };
}

function deny(reason: string): PolicyDecision {
  return { decision: "deny", reason, risk: "high" };
}
