export type SafetyMode = "strict" | "balanced" | "open";

export type BridgeConfig = {
  host: string;
  port: number;
  bridgeToken: string | null;
  homeAssistantUrl: string;
  homeAssistantToken: string | null;
  codexEnabled: boolean;
  codexCommand: string;
  codexHome: string;
  model: string;
  safetyMode: SafetyMode;
  logLevel: "trace" | "debug" | "info" | "warn" | "error";
};

export type HomeAssistantState = {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
};

export type ServiceCallRequest = {
  domain: string;
  service: string;
  target?: Record<string, unknown>;
  data?: Record<string, unknown>;
};

export type PolicyDecision =
  | {
      decision: "allow";
      reason: string;
      risk: "low";
    }
  | {
      decision: "approval_required";
      reason: string;
      risk: "medium" | "high";
    }
  | {
      decision: "deny";
      reason: string;
      risk: "high";
    };

export type BridgeEvent = {
  id: string;
  sessionId: string;
  type:
    | "session.created"
    | "user.message"
    | "assistant.delta"
    | "assistant.completed"
    | "assistant.error"
    | "ha.policy"
    | "ha.result"
    | "approval.requested"
    | "approval.resolved";
  createdAt: string;
  payload: Record<string, unknown>;
};

export type BridgeSession = {
  id: string;
  runtime: "mock" | "codex";
  codexThreadId?: string;
  createdAt: string;
};

export type ApprovalRequest = {
  id: string;
  sessionId?: string;
  status: "pending" | "approved" | "rejected";
  action: {
    type: "ha_service_call";
    request: ServiceCallRequest;
  };
  decision: PolicyDecision;
  createdAt: string;
  resolvedAt?: string;
};
