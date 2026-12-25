import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const schema = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");

const SUPABASE_BASICS = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false);
  grant usage on schema storage to service_role; grant select on storage.buckets to service_role;
`;

const OPERATORS: Record<string, string> = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const quoted = (name: string) => `"${name.replaceAll('"', "")}"`;

/**
 * A small stand-in for Supabase: real Postgres running the real schema.sql, behind the parts of
 * the REST and storage APIs that the app uses.
 */
export async function createSupabaseMock() {
  const db = new PGlite();
  await db.exec(SUPABASE_BASICS);
  await db.exec(schema);
  await db.exec("set role service_role");
  const files = new Map<string, Uint8Array>();

  function where(params: URLSearchParams, values: unknown[]): string {
    const clauses: string[] = [];
    for (const [column, expression] of params) {
      if (RESERVED.has(column)) continue;
      const negated = expression.startsWith("not.");
      const [operator = "", ...rest] = (negated ? expression.slice(4) : expression).split(".");
      const operand = rest.join(".");
      let clause: string;
      if (operator === "is") clause = `${quoted(column)} is ${operand === "null" ? "null" : operand}`;
      else if (operator === "in") {
        const list = operand.slice(1, -1).split(",").map((item) => item.replace(/^"|"$/g, ""));
        values.push(list);
        clause = `${quoted(column)}::text = any ($${values.length}::text[])`;
      } else {
        const sql = OPERATORS[operator];
        if (!sql) throw new Error(`Unsupported filter ${operator}`);
        values.push(operand);
        clause = `${quoted(column)} ${sql} $${values.length}`;
      }
      clauses.push(negated ? `not (${clause})` : clause);
    }
    return clauses.length > 0 ? ` where ${clauses.join(" and ")}` : "";
  }

  async function rows(sql: string, values: unknown[]): Promise<unknown[]> {
    const result = await db.query<{ row: unknown }>(`with result as (${sql}) select to_jsonb(result) as row from result`, values);
    return result.rows.map(({ row }) => row);
  }

  async function table(name: string, request: Request, url: URL): Promise<Response> {
    const target = `public.${quoted(name)}`;
    const values: unknown[] = [];
    const single = request.headers.get("accept")?.includes("vnd.pgrst.object") ?? false;
    const wantsRows = request.headers.get("prefer")?.includes("return=representation") ?? false;
    let found: unknown[];

    if (request.method === "GET") {
      let sql = `select * from ${target}${where(url.searchParams, values)}`;
      const order = url.searchParams.get("order");
      if (order) {
        const terms = order.split(",").map((term) => {
          const [column = "", direction = "asc"] = term.split(".");
          return `${quoted(column)} ${direction === "desc" ? "desc" : "asc"}`;
        });
        sql += ` order by ${terms.join(", ")}`;
      }
      const limit = url.searchParams.get("limit");
      if (limit) sql += ` limit ${Number(limit)}`;
      found = await rows(sql, values);
    } else if (request.method === "POST") {
      const body = (await request.json()) as Record<string, unknown> | Record<string, unknown>[];
      const records = Array.isArray(body) ? body : [body];
      const columns = [...new Set(records.flatMap((record) => Object.keys(record)))].map(quoted).join(", ");
      values.push(JSON.stringify(records));
      const conflict = url.searchParams.get("on_conflict");
      const upsert = conflict
        ? ` on conflict (${conflict.split(",").map(quoted).join(", ")}) do update set (${columns}) = row(${columns
            .split(", ")
            .map((column) => `excluded.${column}`)
            .join(", ")})`
        : "";
      found = await rows(
        `insert into ${target} (${columns}) select ${columns} from jsonb_populate_recordset(null::${target}, $1::text::jsonb)${upsert} returning *`,
        values,
      );
    } else if (request.method === "PATCH") {
      const body = (await request.json()) as Record<string, unknown>;
      values.push(JSON.stringify(body));
      const sets = Object.keys(body).map(
        (column) => `${quoted(column)} = (jsonb_populate_record(null::${target}, $1::text::jsonb)).${quoted(column)}`,
      );
      found = await rows(`update ${target} set ${sets.join(", ")}${where(url.searchParams, values)} returning *`, values);
    } else {
      found = await rows(`delete from ${target}${where(url.searchParams, values)} returning *`, values);
    }

    if (single) {
      return found.length === 1
        ? json(found[0])
        : json({ code: "PGRST116", message: "Cannot coerce the result to a single JSON object", details: `The result contains ${found.length} rows` }, 406);
    }
    return request.method === "GET" || wantsRows ? json(found) : json(null, request.method === "POST" ? 201 : 204);
  }

  async function rpc(name: string, request: Request): Promise<Response> {
    const args = (await request.json()) as Record<string, unknown>;
    const names = Object.keys(args);
    const call = names.map((arg, index) => `${quoted(arg)} => $${index + 1}`).join(", ");
    const result = await db.query<{ value: unknown }>(
      `select to_jsonb(value) as value from public.${quoted(name)}(${call}) as value`,
      names.map((arg) => args[arg]),
    );
    const returned = result.rows.map(({ value }) => value);
    return json(name === "delete_visit" ? returned : (returned[0] ?? null));
  }

  async function storage(request: Request, path: string): Promise<Response> {
    if (request.method === "DELETE") {
      const { prefixes } = (await request.json()) as { prefixes: string[] };
      for (const prefix of prefixes) files.delete(`${path}/${prefix}`);
      return json([]);
    }
    if (request.method === "GET") {
      const file = files.get(path);
      return file
        ? new Response(file.slice(), { headers: { "Content-Type": "audio/mpeg" } })
        : json({ statusCode: "404", error: "not_found", message: "Object not found" }, 400);
    }
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = [...form.values()].find((value) => value instanceof Blob);
      files.set(path, new Uint8Array(await (file as Blob).arrayBuffer()));
    } else {
      files.set(path, new Uint8Array(await request.arrayBuffer()));
    }
    return json({ Key: path, Id: "mock" });
  }

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const rest = /^\/rest\/v1\/(?:(rpc)\/)?([a-z_]+)$/.exec(url.pathname);
    try {
      if (rest?.[2]) return rest[1] ? await rpc(rest[2], request) : await table(rest[2], request, url);
      const bucket = /^\/storage\/v1\/bucket\/([\w-]+)$/.exec(url.pathname);
      if (bucket) {
        const { rows } = await db.query("select * from storage.buckets where id = $1", [bucket[1]]);
        return rows[0] ? json(rows[0]) : json({ statusCode: "404", error: "not_found", message: "Bucket not found" }, 400);
      }
      const object = /^\/storage\/v1\/object\/(?:authenticated\/)?(.+)$/.exec(url.pathname);
      if (object?.[1]) return await storage(request, object[1]);
    } catch (error) {
      return json({ code: "P0001", message: error instanceof Error ? error.message : "error" }, 400);
    }
    return json({ message: `Unhandled ${request.method} ${url.pathname}` }, 404);
  }

  return { db, files, handle };
}

export type SupabaseMock = Awaited<ReturnType<typeof createSupabaseMock>>;
