// Turns a model's declared commands (capabilities + OpenAPI schema) into a simple, uniform
// description: name, description and typed parameters. Used for validation and auto-UIs.

export interface ParamInfo {
  name: string;
  type: "string" | "number" | "integer" | "boolean" | "enum" | "array" | "file" | "object" | "unknown";
  required: boolean;
  options?: (string | number)[];
  min?: number;
  max?: number;
  default?: unknown;
  description?: string;
}

export interface CommandInfo {
  name: string;
  description?: string;
  params: ParamInfo[];
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

function resolveRef(root: Json | undefined, node: unknown): unknown {
  if (!isObj(node) || typeof node.$ref !== "string" || !root) return node;
  const path = node.$ref.replace(/^#\//, "").split("/");
  let cur: unknown = root;
  for (const p of path) cur = isObj(cur) ? cur[p] : undefined;
  return cur ?? node;
}

function paramFrom(name: string, raw: unknown, required: boolean, root?: Json): ParamInfo {
  let s = resolveRef(root, raw) as Json;
  if (isObj(s) && Array.isArray(s.anyOf)) {
    const nonNull = (s.anyOf as Json[]).map((x) => resolveRef(root, x) as Json).find((x) => x?.type !== "null");
    if (nonNull) s = { ...nonNull, description: s.description ?? nonNull.description, default: s.default ?? nonNull.default };
  }
  const base = { name, required, description: s?.description as string | undefined, default: s?.default };
  if (Array.isArray(s?.enum)) return { ...base, type: "enum", options: s.enum as (string | number)[] };
  if (isObj(s?.properties) && "upload_id" in (s.properties as Json)) return { ...base, type: "file" };
  const t = s?.type;
  if (t === "number" || t === "integer") {
    return {
      ...base,
      type: t,
      min: (s.minimum ?? s.exclusiveMinimum) as number | undefined,
      max: (s.maximum ?? s.exclusiveMaximum) as number | undefined,
    };
  }
  if (t === "string" || t === "boolean" || t === "array" || t === "object") return { ...base, type: t };
  return { ...base, type: "unknown" };
}

function paramsFromObjectSchema(schema: unknown, root?: Json): ParamInfo[] {
  const s = resolveRef(root, schema) as Json;
  if (!isObj(s) || !isObj(s.properties)) return [];
  const req = new Set((s.required as string[]) ?? []);
  return Object.entries(s.properties as Json).map(([k, v]) => paramFrom(k, v, req.has(k), root));
}

/** Commands from the OpenAPI document: each operation's request body schema. */
function commandsFromOpenApi(doc: unknown): Map<string, CommandInfo> {
  const out = new Map<string, CommandInfo>();
  if (!isObj(doc) || !isObj(doc.paths)) return out;
  for (const [path, item] of Object.entries(doc.paths as Json)) {
    if (!isObj(item)) continue;
    for (const op of Object.values(item)) {
      if (!isObj(op)) continue;
      const name = (op.operationId as string) || path.replace(/^\//, "").split("/").pop() || path;
      const body = isObj(op.requestBody) ? (op.requestBody as Json).content : undefined;
      const json = isObj(body) ? ((body as Json)["application/json"] as Json | undefined) : undefined;
      out.set(name, {
        name,
        description: (op.summary as string) || (op.description as string) || undefined,
        params: paramsFromObjectSchema(json?.schema, doc as Json),
      });
    }
  }
  return out;
}

export function describeCommands(
  capCommands: { name: string; description?: string; schema?: unknown }[] | undefined,
  openapi: unknown,
): CommandInfo[] {
  const fromDoc = commandsFromOpenApi(openapi);
  const merged = new Map<string, CommandInfo>();
  for (const c of capCommands ?? []) {
    const doc = fromDoc.get(c.name);
    const params = c.schema ? paramsFromObjectSchema(c.schema) : doc?.params ?? [];
    merged.set(c.name, { name: c.name, description: c.description ?? doc?.description, params });
  }
  for (const [name, c] of fromDoc) if (!merged.has(name)) merged.set(name, c);
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
}
