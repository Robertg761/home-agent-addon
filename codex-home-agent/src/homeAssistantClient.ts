import type { HomeAssistantState, ServiceCallRequest } from "./types.js";

export type FetchLike = typeof fetch;

export class HomeAssistantClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string | null,
    private readonly fetchImpl: FetchLike = fetch
  ) {}

  async health(): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.request("/api/");
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async getState(entityId: string): Promise<HomeAssistantState> {
    return this.request<HomeAssistantState>(`/api/states/${encodeURIComponent(entityId)}`);
  }

  async listStates(): Promise<HomeAssistantState[]> {
    return this.request<HomeAssistantState[]>("/api/states");
  }

  async searchEntities(filters: { query?: string; domain?: string } = {}): Promise<HomeAssistantState[]> {
    const states = await this.listStates();
    const query = filters.query?.toLowerCase().trim();
    const domain = filters.domain?.toLowerCase().trim();

    return states.filter((state) => {
      const friendlyName = String(state.attributes.friendly_name ?? "").toLowerCase();
      const entityId = state.entity_id.toLowerCase();
      const matchesQuery = !query || entityId.includes(query) || friendlyName.includes(query);
      const matchesDomain = !domain || entityId.startsWith(`${domain}.`);
      return matchesQuery && matchesDomain;
    });
  }

  async callService(request: ServiceCallRequest): Promise<unknown> {
    return this.request(`/api/services/${encodeURIComponent(request.domain)}/${encodeURIComponent(request.service)}`, {
      method: "POST",
      body: JSON.stringify({
        ...(request.target ?? {}),
        ...(request.data ?? {})
      })
    });
  }

  private async request<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("content-type", "application/json");

    if (this.token) {
      headers.set("authorization", `Bearer ${this.token}`);
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...init,
      headers
    });

    if (!response.ok) {
      throw new Error(`Home Assistant request failed: ${response.status} ${response.statusText}`);
    }

    const text = await response.text();
    if (!text) {
      return {} as T;
    }

    return JSON.parse(text) as T;
  }
}
