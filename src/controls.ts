// Scene ↔ Model: map held keys to model commands. Works for any model: you name the command
// and the data to send on press and on release (e.g. LingBot's persistent movement state).
import type { ReactorThreeSession } from "./session.js";

export interface KeyBinding {
  command: string;
  press: Record<string, unknown>;
  /** Sent when the key is released. Omit for one-shot commands. */
  release?: Record<string, unknown>;
}

export function bindKeys(session: ReactorThreeSession, map: Record<string, KeyBinding>, target: Window = window) {
  const held = new Set<string>();
  const send = (b: KeyBinding, data: Record<string, unknown>) =>
    session.command(b.command, data).catch((e) => console.warn("[threejs-realtime-video-editing]", e.message));
  const down = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const b = map[k];
    if (!b || held.has(k)) return;
    const el = target.document.activeElement;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
    held.add(k);
    void send(b, b.press);
  };
  const up = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const b = map[k];
    if (!b || !held.delete(k)) return;
    if (b.release) void send(b, b.release);
  };
  const blur = () => {
    for (const k of held) {
      const b = map[k];
      if (b?.release) void send(b, b.release);
    }
    held.clear();
  };
  target.addEventListener("keydown", down);
  target.addEventListener("keyup", up);
  target.addEventListener("blur", blur);
  return () => {
    blur();
    target.removeEventListener("keydown", down);
    target.removeEventListener("keyup", up);
    target.removeEventListener("blur", blur);
  };
}
