// Server side: swap your Reactor API key for a short-lived session token. Run this in a route
// on your own server so the key never reaches the browser; `tokenFrom()` fetches the result.

export interface MintTokenOptions {
  /** Your `rk_...` key. Keep it on the server. */
  apiKey: string;
  /** Models the token may open sessions on, as `owner/name`. */
  models: string[];
  maxSessions?: number;
  maxSessionSeconds?: number;
  apiUrl?: string;
}

export interface SessionToken {
  jwt: string;
  expires_at?: string;
}

export async function mintToken(opts: MintTokenOptions): Promise<SessionToken> {
  const res = await fetch(`${opts.apiUrl ?? "https://api.reactor.inc"}/tokens`, {
    method: "POST",
    headers: { "Reactor-API-Key": opts.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      authorization_details: [
        {
          type: "session",
          resources: { models: { match: opts.models } },
          constraints: {
            max_sessions: opts.maxSessions ?? 10,
            max_session_duration_seconds: opts.maxSessionSeconds ?? 1800,
          },
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Reactor refused the token request (${res.status})`);
  return (await res.json()) as SessionToken;
}
