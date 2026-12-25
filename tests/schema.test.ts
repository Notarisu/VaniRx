import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { createSupabaseMock, type SupabaseMock } from "./mocks/supabase";

const TABLES = ["doctors", "patients", "encounters", "turns", "prescriptions", "rx_items", "patient_audio", "audit_log", "api_usage"];

let mock: SupabaseMock;
const one = async <T>(sql: string, values: unknown[] = []) => (await mock.db.query<T>(sql, values)).rows[0] as T;

async function newVisit() {
  const doctor = await one<{ id: string }>(
    `insert into doctors (name, registration_number, specialty, language) values ('Dr Test', $1, 'general', 'hi-IN') returning id`,
    [crypto.randomUUID()],
  );
  const patient = await one<{ id: string }>(`insert into patients (name, language) values ('Test', 'ta-IN') returning id`);
  const visit = await one<{ id: string }>(`insert into encounters (doctor_id, patient_id) values ($1, $2) returning id`, [doctor.id, patient.id]);
  const rx = await one<{ id: string }>(`insert into prescriptions (encounter_id) values ($1) returning id`, [visit.id]);
  return { visit: visit.id, rx: rx.id };
}

beforeAll(async () => {
  mock = await createSupabaseMock();
});

describe("schema.sql", () => {
  it("can be run a second time without errors or lost data", async () => {
    const { visit } = await newVisit();
    await mock.db.exec("reset role");
    await mock.db.exec(readFileSync("supabase/schema.sql", "utf8"));
    await mock.db.exec("set role service_role");
    expect(await one(`select id from encounters where id = $1`, [visit])).toBeTruthy();
  });

  it("turns on row level security everywhere and adds no public policy", async () => {
    const { rows } = await mock.db.query<{ relname: string }>(
      `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity order by relname`,
    );
    expect(rows.map((row) => row.relname)).toEqual([...TABLES].sort());
    expect(await one(`select count(*)::int as n from pg_policies`)).toEqual({ n: 0 });
  });

  it("gives anonymous visitors no access to tables or functions", async () => {
    await mock.db.exec("reset role; set role anon");
    for (const table of TABLES) await expect(mock.db.query(`select * from public.${table}`)).rejects.toThrow(/permission denied/);
    await expect(mock.db.query(`select public.claim_api_call('chat', 10)`)).rejects.toThrow(/permission denied/);
    await mock.db.exec("reset role; set role service_role");
  });

  it("keeps the audio bucket private", async () => {
    await mock.db.exec("reset role");
    expect(await one(`select public from storage.buckets where id = 'patient-audio'`)).toEqual({ public: false });
    await mock.db.exec("set role service_role");
  });

  it("refuses to approve until allergies, every line and any advice are approved", async () => {
    const { visit, rx } = await newVisit();
    const approve = () => mock.db.query(`select approve_prescription($1)`, [rx]);
    await expect(approve()).rejects.toThrow("allergies_unconfirmed");
    await mock.db.query(`update encounters set allergy_status = 'none_reported' where id = $1`, [visit]);
    await expect(approve()).rejects.toThrow("no_items");
    await mock.db.query(`insert into rx_items (prescription_id, approved_at) values ($1, now()), ($1, null)`, [rx]);
    await expect(approve()).rejects.toThrow("items_unapproved");
    await mock.db.query(`update rx_items set approved_at = now() where prescription_id = $1`, [rx]);
    await mock.db.query(`update prescriptions set advice_text = 'Rest' where id = $1`, [rx]);
    await expect(approve()).rejects.toThrow("advice_unapproved");
    await mock.db.query(`update prescriptions set advice_approved_at = now() where id = $1`, [rx]);
    await approve();
    await expect(approve()).rejects.toThrow("not_a_draft");
  });

  it("freezes approved lines and makes a new version for changes", async () => {
    const { visit, rx } = await newVisit();
    await mock.db.query(`update encounters set allergy_status = 'none_reported' where id = $1`, [visit]);
    await mock.db.query(`insert into rx_items (prescription_id, medicine_generic, approved_at) values ($1, 'Azithromycin', now())`, [rx]);
    await mock.db.query(`select approve_prescription($1)`, [rx]);
    await expect(mock.db.query(`update rx_items set strength = '1 g' where prescription_id = $1`, [rx])).rejects.toThrow("prescription_locked");
    await expect(mock.db.query(`delete from rx_items where prescription_id = $1`, [rx])).rejects.toThrow("prescription_locked");

    await mock.db.query(`select start_revision($1)`, [visit]);
    const draft = await one<{ id: string; version: number }>(`select id, version from prescriptions where encounter_id = $1 and status = 'draft'`, [visit]);
    expect(draft.version).toBe(2);
    expect(await one(`select medicine_generic, approved_at from rx_items where prescription_id = $1`, [draft.id])).toEqual({
      medicine_generic: "Azithromycin",
      approved_at: null,
    });
  });

  it("stops at the daily limit", async () => {
    await mock.db.exec("delete from api_usage");
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push((await one<{ ok: boolean }>(`select claim_api_call('chat', 3) as ok`)).ok);
    expect(results).toEqual([true, true, true, false]);
  });

  it("lets one caller create each clip", async () => {
    const { visit } = await newVisit();
    const claim = async () => (await one<{ r: string }>(`select claim_clip('h1', 'instruction', 'ta-IN', 'v', $1) as r`, [visit])).r;
    expect(await claim()).toBe("claimed");
    expect(await claim()).toBe("pending");
    await mock.db.query(`update patient_audio set storage_path = 'h1.mp3' where cache_hash = 'h1'`);
    expect(await claim()).toBe("ready");
  });

  it("deletes a visit with everything in it, but keeps clips another visit uses", async () => {
    const first = await newVisit();
    const second = await newVisit();
    for (const [hash, visit] of [["only", first.visit], ["shared", first.visit], ["shared", second.visit]]) {
      await mock.db.query(`select claim_clip($1, 'instruction', 'ta-IN', 'v', $2)`, [hash, visit]);
      await mock.db.query(`update patient_audio set storage_path = $1 || '.mp3' where cache_hash = $1`, [hash]);
    }
    await mock.db.query(`insert into turns (encounter_id, speaker, source_language, target_language, source_text, status) values ($1, 'doctor', 'hi-IN', 'ta-IN', 'x', 'passed')`, [first.visit]);
    await mock.db.query(`insert into audit_log (encounter_id, action) values ($1, 'test')`, [first.visit]);
    await mock.db.query(`insert into rx_items (prescription_id) values ($1)`, [first.rx]);
    const { rows } = await mock.db.query<{ delete_visit: string }>(`select delete_visit($1)`, [first.visit]);
    expect(rows.map((row) => row.delete_visit)).toEqual(["only.mp3"]);
    expect(
      await one(
        `select (select count(*) from encounters where id = $1)::int + (select count(*) from turns where encounter_id = $1)::int
         + (select count(*) from prescriptions where encounter_id = $1)::int + (select count(*) from audit_log where encounter_id = $1)::int
         + (select count(*) from rx_items where prescription_id = $2)::int as n`,
        [first.visit, first.rx],
      ),
    ).toEqual({ n: 0 });
  });
});
