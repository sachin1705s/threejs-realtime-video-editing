import { NextResponse } from "next/server";

// Exchanges the server-side REACTOR_API_KEY for a short-lived, session-scoped JWT.
// The browser only ever sees this token, never the key.
//
// The client may ask for specific models ({ models: [...] }); only models on the server's
// allowlist are granted. Override the allowlist with REACTOR_MODELS (comma-separated).
const DEFAULT_MODELS = [
  "reactor/eden-live",
  "reactor/sana-streaming",
  "reactor/lingbot-world-2",
  "reactor/lingbot",
  "reactor/helios",
  "reactor/longlive-v2",
  "reactor/visko-orbis-stable",
];

function allowlist() {
  const env = process.env.REACTOR_MODELS?.split(",").map((s) => s.trim()).filter(Boolean);
  return env?.length ? env : DEFAULT_MODELS;
}

export async function POST(req: Request) {
  const apiKey = process.env.REACTOR_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "REACTOR_API_KEY is not set. Copy .env.example to .env.local and add your key." },
      { status: 500 },
    );
  }

  const allowed = allowlist();
  let requested: string[] = [];
  try {
    const body = await req.json();
    if (Array.isArray(body?.models)) requested = body.models.filter((m: unknown) => typeof m === "string");
  } catch {
    /* no body: grant the default set */
  }
  const models = requested.length ? requested.filter((m) => allowed.includes(m)) : allowed;
  if (!models.length) {
    return NextResponse.json({ error: `None of ${requested.join(", ")} is on this server's model allowlist.` }, { status: 403 });
  }

  const result = await fetch("https://api.reactor.inc/tokens", {
    method: "POST",
    headers: { "Reactor-API-Key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      authorization_details: [
        {
          type: "session",
          resources: { models: { match: models } },
          constraints: { max_sessions: 10, max_session_duration_seconds: 1800 },
        },
      ],
    }),
    cache: "no-store",
  });

  if (!result.ok) {
    return NextResponse.json({ error: "Could not create a session token" }, { status: 502 });
  }
  const { jwt, expires_at } = await result.json();
  return NextResponse.json({ jwt, expires_at, models });
}
