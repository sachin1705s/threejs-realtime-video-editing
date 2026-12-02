"use client";
// Minimal probe page for scripted capability discovery (see scripts/probe-models.mjs).
import { useEffect } from "react";
import { ReactorThreeSession, tokenFrom } from "reactor-three";

export default function Probe() {
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__probe = async (model: string) => {
      const s = await ReactorThreeSession.connect({
        model,
        token: tokenFrom("/api/token", {
          method: "POST",
          body: JSON.stringify({ models: [model] }),
          headers: { "Content-Type": "application/json" },
        }),
      });
      const info = s.info;
      const schemaKeys = Object.keys((s.reactor.getSchema() as unknown as Record<string, object>)?.paths ?? {});
      await s.disconnect();
      return { ...info, schemaPaths: schemaKeys.slice(0, 40) };
    };
  }, []);
  return <pre style={{ padding: 20 }}>probe ready</pre>;
}
