import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import type { AgentRuntime } from "./agentRuntime.js";
import { HomeAssistantClient } from "./homeAssistantClient.js";
import { evaluateServiceCall } from "./policy.js";
import { ApprovalStore, SessionStore } from "./sessionStore.js";
import type { BridgeConfig, ServiceCallRequest } from "./types.js";

export type ServerDeps = {
  config: BridgeConfig;
  homeAssistant: HomeAssistantClient;
  runtime: AgentRuntime;
  sessions?: SessionStore;
  approvals?: ApprovalStore;
};

export async function buildServer(deps: ServerDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: deps.config.logLevel } });
  const sessions = deps.sessions ?? new SessionStore();
  const approvals = deps.approvals ?? new ApprovalStore();

  await app.register(cors, { origin: true });

  app.addHook("preHandler", async (request, reply) => {
    if (request.routeOptions.url === "/health" || !deps.config.bridgeToken) {
      return;
    }

    const authorization = request.headers.authorization;
    const headerToken = request.headers["x-bridge-token"];
    const token =
      authorization?.toLowerCase().startsWith("bearer ") === true
        ? authorization.slice("bearer ".length)
        : Array.isArray(headerToken)
          ? headerToken[0]
          : headerToken;

    if (token !== deps.config.bridgeToken) {
      return reply.code(401).send({ error: "unauthorized" });
    }
  });

  app.get("/health", async () => {
    const [ha, runtime] = await Promise.all([deps.homeAssistant.health(), deps.runtime.status()]);

    return {
      ok: ha.ok,
      bridge: {
        version: "0.1.0",
        authConfigured: Boolean(deps.config.bridgeToken),
        safetyMode: deps.config.safetyMode
      },
      homeAssistant: ha,
      codex: runtime
    };
  });

  app.post("/sessions", async () => {
    const session = sessions.create(deps.runtime.kind);
    await deps.runtime.createSession(session, {
      emit: (type, payload) => sessions.append(session.id, type, payload),
      setCodexThread: (threadId) => sessions.setCodexThread(session.id, threadId)
    });
    return { session };
  });

  app.get<{ Params: { sessionId: string } }>("/sessions/:sessionId/events", async (request, reply) => {
    const session = sessions.get(request.params.sessionId);
    if (!session) {
      return reply.code(404).send({ error: "session not found" });
    }

    reply.raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive"
    });

    const writeEvent = (event: unknown) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    for (const event of sessions.listEvents(session.id)) {
      writeEvent(event);
    }

    const unsubscribe = sessions.subscribe(session.id, writeEvent);
    request.raw.on("close", unsubscribe);
  });

  app.post<{ Params: { sessionId: string }; Body: { text?: string } }>("/sessions/:sessionId/messages", async (request, reply) => {
    const session = sessions.get(request.params.sessionId);
    const text = request.body.text?.trim();

    if (!session) {
      return reply.code(404).send({ error: "session not found" });
    }
    if (!text) {
      return reply.code(400).send({ error: "message text is required" });
    }

    sessions.append(session.id, "user.message", { text });

    try {
      await deps.runtime.sendMessage(session, text, {
        emit: (type, payload) => sessions.append(session.id, type, payload),
        setCodexThread: (threadId) => sessions.setCodexThread(session.id, threadId)
      });
    } catch (error) {
      sessions.append(session.id, "assistant.error", {
        message: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }

    return { accepted: true };
  });

  app.get<{ Params: { entityId: string } }>("/ha/states/:entityId", async (request) => {
    return deps.homeAssistant.getState(request.params.entityId);
  });

  app.post<{ Body: { query?: string; domain?: string } }>("/ha/entities/search", async (request) => {
    return deps.homeAssistant.searchEntities(request.body);
  });

  app.post<{ Body: ServiceCallRequest }>("/ha/service-call/policy-check", async (request) => {
    return evaluateServiceCall(request.body, deps.config.safetyMode);
  });

  app.post<{ Body: ServiceCallRequest & { sessionId?: string } }>("/ha/service-call", async (request, reply) => {
    const decision = evaluateServiceCall(request.body, deps.config.safetyMode);
    const sessionId = request.body.sessionId;

    if (sessionId) {
      sessions.append(sessionId, "ha.policy", { decision, request: request.body });
    }

    if (decision.decision === "deny") {
      return reply.code(403).send({ decision });
    }

    if (decision.decision === "approval_required") {
      const approval = approvals.create({ sessionId, request: request.body, decision });
      if (sessionId) {
        sessions.append(sessionId, "approval.requested", { approval });
      }
      return reply.code(202).send({ decision, approval });
    }

    const result = await deps.homeAssistant.callService(request.body);
    if (sessionId) {
      sessions.append(sessionId, "ha.result", { result });
    }
    return { decision, result };
  });

  app.post<{ Params: { approvalId: string }; Body: { decision?: "approve" | "reject" } }>("/approvals/:approvalId", async (request, reply) => {
    if (request.body.decision !== "approve" && request.body.decision !== "reject") {
      return reply.code(400).send({ error: "decision must be approve or reject" });
    }

    const approval = approvals.resolve(request.params.approvalId, request.body.decision);
    if (!approval) {
      return reply.code(404).send({ error: "approval not found" });
    }

    if (approval.sessionId) {
      sessions.append(approval.sessionId, "approval.resolved", { approval });
    }

    if (approval.status === "approved") {
      const result = await deps.homeAssistant.callService(approval.action.request);
      if (approval.sessionId) {
        sessions.append(approval.sessionId, "ha.result", { result });
      }
      return { approval, result };
    }

    return { approval };
  });

  return app;
}
