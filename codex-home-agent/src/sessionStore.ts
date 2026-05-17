import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import type { ApprovalRequest, BridgeEvent, BridgeSession, PolicyDecision, ServiceCallRequest } from "./types.js";

export class SessionStore {
  private readonly sessions = new Map<string, BridgeSession>();
  private readonly events = new Map<string, BridgeEvent[]>();
  private readonly emitter = new EventEmitter();

  create(runtime: BridgeSession["runtime"]): BridgeSession {
    const session: BridgeSession = {
      id: randomUUID(),
      runtime,
      createdAt: new Date().toISOString()
    };
    this.sessions.set(session.id, session);
    this.events.set(session.id, []);
    this.append(session.id, "session.created", { runtime });
    return session;
  }

  get(sessionId: string): BridgeSession | undefined {
    return this.sessions.get(sessionId);
  }

  setCodexThread(sessionId: string, codexThreadId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.codexThreadId = codexThreadId;
    }
  }

  listEvents(sessionId: string): BridgeEvent[] {
    return this.events.get(sessionId) ?? [];
  }

  append(sessionId: string, type: BridgeEvent["type"], payload: Record<string, unknown>): BridgeEvent {
    const event: BridgeEvent = {
      id: randomUUID(),
      sessionId,
      type,
      createdAt: new Date().toISOString(),
      payload
    };
    const sessionEvents = this.events.get(sessionId) ?? [];
    sessionEvents.push(event);
    this.events.set(sessionId, sessionEvents);
    this.emitter.emit(sessionId, event);
    return event;
  }

  subscribe(sessionId: string, listener: (event: BridgeEvent) => void): () => void {
    this.emitter.on(sessionId, listener);
    return () => this.emitter.off(sessionId, listener);
  }
}

export class ApprovalStore {
  private readonly approvals = new Map<string, ApprovalRequest>();

  create(input: {
    sessionId?: string;
    request: ServiceCallRequest;
    decision: PolicyDecision;
  }): ApprovalRequest {
    const approval: ApprovalRequest = {
      id: randomUUID(),
      sessionId: input.sessionId,
      status: "pending",
      action: {
        type: "ha_service_call",
        request: input.request
      },
      decision: input.decision,
      createdAt: new Date().toISOString()
    };
    this.approvals.set(approval.id, approval);
    return approval;
  }

  get(id: string): ApprovalRequest | undefined {
    return this.approvals.get(id);
  }

  resolve(id: string, decision: "approve" | "reject"): ApprovalRequest | undefined {
    const approval = this.approvals.get(id);
    if (!approval || approval.status !== "pending") {
      return approval;
    }
    approval.status = decision === "approve" ? "approved" : "rejected";
    approval.resolvedAt = new Date().toISOString();
    return approval;
  }
}
