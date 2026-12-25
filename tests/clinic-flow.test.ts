import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as session from "@/app/api/session/route";
import * as visits from "@/app/api/clinic/visits/route";
import * as visit from "@/app/api/clinic/visits/[visitId]/route";
import * as consent from "@/app/api/clinic/visits/[visitId]/consent/route";
import * as turns from "@/app/api/clinic/visits/[visitId]/turns/route";
import * as turnAudio from "@/app/api/clinic/visits/[visitId]/turns/[turnId]/audio/route";
import * as phrases from "@/app/api/clinic/visits/[visitId]/phrases/route";
import * as dictation from "@/app/api/clinic/visits/[visitId]/dictate/route";
import * as items from "@/app/api/clinic/visits/[visitId]/items/route";
import * as item from "@/app/api/clinic/visits/[visitId]/items/[itemId]/route";
import * as itemApproval from "@/app/api/clinic/visits/[visitId]/items/[itemId]/approve/route";
import * as allergies from "@/app/api/clinic/visits/[visitId]/allergies/route";
import * as suggest from "@/app/api/clinic/visits/[visitId]/allergies/suggest/route";
import * as advice from "@/app/api/clinic/visits/[visitId]/advice/route";
import * as adviceApproval from "@/app/api/clinic/visits/[visitId]/advice/approve/route";
import * as approval from "@/app/api/clinic/visits/[visitId]/approve/route";
import * as audio from "@/app/api/clinic/visits/[visitId]/audio/route";
import * as link from "@/app/api/clinic/visits/[visitId]/link/route";
import * as revision from "@/app/api/clinic/visits/[visitId]/revision/route";
import * as patientAudio from "@/app/api/p/[token]/audio/[clipId]/route";
import type { ItemRow, TurnRow } from "@/lib/db/records";
import { openPatientLink, type PatientView } from "@/lib/patient-view";
import type { PrescriptionView } from "@/lib/prescription-view";
import { emptySchedule, type RxFields } from "@/lib/rx/types";
import { openLive } from "@/lib/server/context";
import type { TurnEvent } from "@/lib/talk/turns";
import { TEMPLATES } from "@/lib/templates";
import { chatReply, prismAnswers, schemaName, userText } from "./mocks/sarvam";
import { clinicRequest, createWorld, readEvents, recording, TEST_ENV, withParams, type World } from "./mocks/world";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

const SAID = "Amoxicillin 500 mg capsule, एक capsule सुबह दोपहर रात खाने के बाद 5 दिन";
const extracted = {
  items: [
    {
      medicine: "Amoxicillin", strength: "500 mg", form: "capsule", dose_qty: 1, times: ["morning", "afternoon", "night"],
      food: "after", duration_days: 5, as_needed: false, as_needed_reason: null, source_text: SAID,
      quotes: {
        medicine: "Amoxicillin", strength: "500 mg", form: "capsule", dose_qty: "एक capsule", times: "सुबह दोपहर रात",
        food: "खाने के बाद", duration_days: "5 दिन", as_needed: null,
      },
    },
  ],
};

let world: World;

function scriptSarvam() {
  const { sarvam } = world;
  sarvam.calls.length = 0;
  sarvam.on("/speech-to-text", (call) => ({
    transcript: call.form?.get("language_code") === "ta-IN" ? "எனக்கு பென்சிலின் ஒவ்வாமை" : "क्या बुखार है, 2 दिन से?",
  }));
  sarvam.on("/v2/dictate", () => ({ transcript: "amoxilin 500", text: SAID, corrections: [{ heard: "amoxilin", wrote: "Amoxicillin" }], degraded: null }));
  sarvam.on("/v2/chat/completions", (call) => {
    if (schemaName(call) === "prescription_items") return chatReply(extracted);
    if (schemaName(call) === "allergy_mentions") {
      return chatReply({ allergies: [{ substance: "penicillin", quote: "பென்சிலின் ஒவ்வாமை" }, { substance: "eggs", quote: "never said" }] });
    }
    return chatReply({ source: userText(call), translation: "translated 2" });
  });
  sarvam.on("/translate", () => ({ translated_text: "back 2" }));
  sarvam.on("/v2/systemone", (call) => prismAnswers(call));
}

const body = async <T,>(response: Response): Promise<T> => (await response.json()) as T;
const post = (data?: unknown) => clinicRequest("POST", data);

async function newVisit(patientLanguage = "ta-IN"): Promise<string> {
  const response = await visits.POST(
    post({
      doctor: { name: "Dr Asha Rao", registration_number: "TEST-1", specialty: "general", language: "hi-IN" },
      patient: { name: "Meena", age: 34, language: patientLanguage },
    }),
    // What Next.js really passes to a route without a [segment].
    { params: Promise.resolve(undefined as never) },
  );
  expect(response.status).toBe(200);
  return (await body<{ id: string }>(response)).id;
}

const view = async (visitId: string) => body<PrescriptionView>(await items.GET(clinicRequest("GET"), withParams({ visitId })));

const fields = (row: ItemRow, changes: Partial<RxFields> = {}): RxFields => ({
  medicine_generic: row.medicine_generic, brand: row.brand, strength: row.strength, form: row.form, dose_qty: row.dose_qty,
  schedule: row.schedule, food: row.food, duration_days: row.duration_days, as_needed: row.as_needed,
  as_needed_reason: row.as_needed_reason, source_text: row.source_text, ...changes,
});

const AZITHROMYCIN: Partial<RxFields> = {
  medicine_generic: "Azithromycin", brand: null, strength: "500 mg", form: "tablet", dose_qty: 1,
  schedule: { ...emptySchedule(), morning: true }, food: "after", duration_days: 3, source_text: null,
};

const approve = (visitId: string, row: ItemRow, changes: Partial<RxFields> = {}, override_reason: string | null = null) =>
  itemApproval.POST(post({ fields: fields(row, changes), override_reason }), withParams({ visitId, itemId: row.id }));

const confirm = (visitId: string, labels: string[]) =>
  allergies.PUT(clinicRequest("PUT", { labels }), withParams({ visitId }));

async function dictated(visitId: string): Promise<ItemRow> {
  await (await dictation.POST(post(recording()), withParams({ visitId }))).text();
  return (await view(visitId)).items[0]!;
}

async function approvedVisit(): Promise<{ visitId: string; token: string }> {
  const visitId = await newVisit();
  const row = await dictated(visitId);
  await confirm(visitId, ["Penicillin"]);
  expect((await approve(visitId, row, AZITHROMYCIN)).status).toBe(200);
  const response = await approval.POST(post(), withParams({ visitId }));
  expect(response.status).toBe(200);
  const { token } = await body<{ token: string }>(response);
  return { visitId, token };
}

const open = (token: string) => openPatientLink(openLive().db, token);
async function readyView(token: string): Promise<PatientView> {
  const result = await open(token);
  if (result.state !== "ready") throw new Error(result.state);
  return result.view;
}

const audit = async (visitId: string) =>
  (await world.supabase.db.query<{ action: string; detail: Record<string, unknown> }>(
    "select action, detail from audit_log where encounter_id = $1 order by id", [visitId],
  )).rows;

beforeAll(async () => {
  world = await createWorld();
});

beforeEach(async () => {
  Object.assign(process.env, TEST_ENV);
  scriptSarvam();
  await world.supabase.db.exec("delete from api_usage");
});

describe("the demo story", () => {
  it("goes from allergy to flagged amoxicillin to spoken azithromycin", async () => {
    const visitId = await newVisit();
    await consent.POST(post(), withParams({ visitId }));
    await (await turns.POST(post(recording({ speaker: "patient" })), withParams({ visitId }))).text();

    const { suggestions } = await body<{ suggestions: { label: string }[] }>(await suggest.POST(post(), withParams({ visitId })));
    expect(suggestions).toMatchObject([{ label: "penicillin", matches: "penicillin" }]);

    const row = await dictated(visitId);
    expect(row).toMatchObject({ medicine_generic: "Amoxicillin", strength: "500 mg", duration_days: 5, approved_at: null });
    expect(row.flags.map((flag) => flag.code)).toContain("name_corrected");

    const afterAllergy = await body<PrescriptionView>(await confirm(visitId, ["Penicillin"]));
    expect(afterAllergy.items[0]?.flags).toContainEqual(expect.objectContaining({ code: "allergy", severity: "block" }));

    const blocked = await approve(visitId, row);
    expect(blocked.status).toBe(409);
    expect((await body<{ error: string }>(blocked)).error).toContain("Allergy conflict");

    const { prescription } = await body<PrescriptionView>(await approve(visitId, row, AZITHROMYCIN));
    expect(prescription?.dictations[0]).toMatchObject({ transcript: "amoxilin 500", corrections: [{ heard: "amoxilin", wrote: "Amoxicillin" }] });

    const { token } = await body<{ token: string }>(await approval.POST(post(), withParams({ visitId })));
    const { clips } = await body<{ clips: { state: string }[] }>(await audio.POST(post(), withParams({ visitId })));
    expect(clips.map((clip) => clip.state)).toEqual(["ready"]);

    const patient = await readyView(token);
    expect(patient.reviewed).toBe(TEMPLATES["ta-IN"]?.reviewed);
    expect(patient.lines[0]?.explanation).toEqual({
      kind: "synthetic",
      text: "Azithromycin, ஐந்நூறு மில்லிகிராம். காலையில் ஒரு மாத்திரை, உணவுக்குப் பிறகு எடுத்துக்கொள்ளுங்கள். மூன்று நாட்களுக்கு எடுத்துக்கொள்ளுங்கள்.",
    });
    const clip = await patientAudio.GET(new Request("https://app.test"), withParams({ token, clipId: patient.lines[0]!.id }));
    expect([clip.status, clip.headers.get("content-type")]).toEqual([200, "audio/mpeg"]);
    expect((await audit(visitId)).map((entry) => entry.action)).toEqual([
      "consent_given", "allergies_confirmed", "item_edited", "item_approved", "prescription_approved", "patient_link_created",
    ]);
  });
});

describe("nothing reaches the patient before approval", () => {
  it("makes no link and no audio for a draft", async () => {
    const visitId = await newVisit();
    await dictated(visitId);
    expect((await link.POST(post(), withParams({ visitId }))).status).toBe(409);
    expect((await audio.POST(post(), withParams({ visitId }))).status).toBe(409);
    expect((await approval.POST(post(), withParams({ visitId }))).status).toBe(409);
    expect(world.sarvam.callsTo("/text-to-speech")).toHaveLength(0);
  });

  it("needs the allergy list confirmed before any line is approved", async () => {
    const visitId = await newVisit();
    const row = await dictated(visitId);
    expect((await approve(visitId, row)).status).toBe(409);
    await confirm(visitId, []);
    expect((await approve(visitId, row)).status).toBe(200);
  });

  it("needs every line approved", async () => {
    const visitId = await newVisit();
    const row = await dictated(visitId);
    await confirm(visitId, []);
    await approve(visitId, row);
    await items.POST(post(), withParams({ visitId }));
    expect((await approval.POST(post(), withParams({ visitId }))).status).toBe(409);
  });

  it("removes an approval when the line is edited or a new allergy conflicts with it", async () => {
    const visitId = await newVisit();
    const row = await dictated(visitId);
    await confirm(visitId, []);
    await approve(visitId, row);
    const edited = await body<PrescriptionView>(
      await item.PATCH(clinicRequest("PATCH", fields(row, { duration_days: 7 })), withParams({ visitId, itemId: row.id })),
    );
    expect(edited.items[0]?.approved_at).toBeNull();
    expect((await body<PrescriptionView>(await approve(visitId, edited.items[0]!))).items[0]?.approved_at).not.toBeNull();
    expect((await body<PrescriptionView>(await confirm(visitId, ["penicillin"]))).items[0]?.approved_at).toBeNull();
  });

  it("hides the old instructions while a change is being made, then shows the new version", async () => {
    const { visitId, token } = await approvedVisit();
    await revision.POST(post(), withParams({ visitId }));
    expect((await open(token)).state).toBe("changing");

    const draft = await view(visitId);
    expect(draft.prescription?.version).toBe(2);
    await approve(visitId, draft.items[0]!, { ...AZITHROMYCIN, duration_days: 5 });
    expect((await open(token)).state).toBe("changing");
    expect(await body(await approval.POST(post(), withParams({ visitId })))).toEqual({ token: null });
    const patient = await readyView(token);
    expect([patient.version, patient.lines[0]?.fields.duration_days]).toEqual([2, 5]);
  });

  it("can discard a change and go back to the approved version", async () => {
    const { visitId, token } = await approvedVisit();
    await revision.POST(post(), withParams({ visitId }));
    await revision.DELETE(clinicRequest("DELETE"), withParams({ visitId }));
    expect((await readyView(token)).version).toBe(1);
  });
});

describe("allergy overrides", () => {
  it("need a typed reason, which is logged, and end when the line changes", async () => {
    const visitId = await newVisit();
    const row = await dictated(visitId);
    await confirm(visitId, ["Penicillin"]);
    expect((await approve(visitId, row, {}, "  ok ")).status).toBe(400);
    const approved = await body<PrescriptionView>(await approve(visitId, row, {}, "Tolerated it in 2025"));
    expect(approved.items[0]?.approved_at).not.toBeNull();
    expect(await audit(visitId)).toContainEqual({
      action: "allergy_overridden",
      detail: { item: row.id, medicine: "Amoxicillin", reason: "Tolerated it in 2025" },
    });
    const edited = await body<PrescriptionView>(
      await item.PATCH(clinicRequest("PATCH", fields(row, { duration_days: 7 })), withParams({ visitId, itemId: row.id })),
    );
    expect(edited.items[0]?.flags.find((flag) => flag.code === "allergy")?.override_reason).toBeUndefined();
  });
});

describe("dictation", () => {
  it("opens an empty form after the model fails twice", async () => {
    world.sarvam.on("/v2/chat/completions", () => ({ choices: [{ message: { content: "not json" } }] }));
    const visitId = await newVisit();
    const events = await readEvents<{ type: string; formFailed?: boolean }>(
      await dictation.POST(post(recording()), withParams({ visitId })),
    );
    expect(events.at(-1)).toMatchObject({ type: "done", formFailed: true });
    expect(world.sarvam.callsTo("/v2/chat/completions")).toHaveLength(2);
    expect((await view(visitId)).items).toMatchObject([{ medicine_generic: null, dose_qty: null, food: null }]);
  });

  it("recovers when only the first answer is invalid", async () => {
    let first = true;
    world.sarvam.on("/v2/chat/completions", () => {
      const answer = first ? { items: [{ medicine: "Amoxicillin" }] } : extracted;
      first = false;
      return chatReply(answer);
    });
    const visitId = await newVisit();
    expect((await dictated(visitId)).medicine_generic).toBe("Amoxicillin");
  });

  it("joins split recordings into one dictation and saves a degraded warning", async () => {
    const texts = ["Amoxicillin 500 mg capsule, एक capsule सुबह दोपहर रात", "खाने के बाद 5 दिन"];
    world.sarvam.on("/v2/dictate", () => ({ transcript: "raw", text: texts.shift() ?? "", corrections: [], degraded: "llm_timeout" }));
    const form = recording();
    form.append("audio", new File([new Uint8Array([4])], "clip", { type: "audio/mp4" }));
    const visitId = await newVisit();
    await (await dictation.POST(post(form), withParams({ visitId }))).text();
    const { prescription, items: rows } = await view(visitId);
    expect(prescription?.dictations).toMatchObject([{ text: SAID, degraded: "llm_timeout" }]);
    expect(rows[0]).toMatchObject({ food: "after", duration_days: 5 });
  });

  it("sends Dictate a shortlist, not the full list", async () => {
    await dictated(await newVisit());
    const vocabulary = JSON.parse(String(world.sarvam.callsTo("/v2/dictate")[0]?.form?.get("vocabulary"))) as unknown[];
    expect(vocabulary.length).toBeGreaterThan(5);
    expect(vocabulary.length).toBeLessThanOrEqual(80);
  });
});

describe("conversation", () => {
  const talk = async (visitId: string, speaker: string) =>
    readEvents<TurnEvent>(await turns.POST(post(recording({ speaker })), withParams({ visitId })));
  const turnsIn = (events: TurnEvent[]): TurnRow[] => events.flatMap((event) => (event.type === "turn" ? [event.turn] : []));
  const play = (visitId: string, turnId: string) => turnAudio.POST(post(), withParams({ visitId, turnId }));

  async function visitWithConsent(language?: string) {
    const visitId = await newVisit(language);
    await consent.POST(post(), withParams({ visitId }));
    return visitId;
  }

  it("refuses to record without consent", async () => {
    const visitId = await newVisit();
    expect(await talk(visitId, "patient")).toMatchObject([{ type: "error", message: expect.stringContaining("consent") }]);
    expect(world.sarvam.calls).toHaveLength(0);
  });

  it("shows the translation before the checks finish, then plays it once they pass", async () => {
    const visitId = await visitWithConsent();
    const events = await talk(visitId, "doctor");
    expect(turnsIn(events).map((turn) => turn.status)).toEqual(["checking", "passed"]);
    expect(turnsIn(events)[0]).toMatchObject({ source_text: "क्या बुखार है, 2 दिन से?", translated_text: "translated 2" });
    expect((await play(visitId, turnsIn(events)[1]!.id)).status).toBe(200);
  });

  it("holds the audio when the numbers differ", async () => {
    world.sarvam.on("/translate", () => ({ translated_text: "back 3" }));
    const visitId = await visitWithConsent();
    const turn = turnsIn(await talk(visitId, "doctor")).at(-1)!;
    expect(turn).toMatchObject({ status: "flagged", flags: [{ code: "numbers" }] });
    expect((await play(visitId, turn.id)).status).toBe(409);
    expect(world.sarvam.callsTo("/text-to-speech")).toHaveLength(0);
  });

  it("holds the audio when the meaning check falls below the threshold", async () => {
    world.sarvam.on("/v2/systemone", (call) => prismAnswers(call, { negation: 0.79 }));
    const visitId = await visitWithConsent();
    const turn = turnsIn(await talk(visitId, "doctor")).at(-1)!;
    expect(turn).toMatchObject({ status: "flagged", flags: [{ code: "negation" }] });
    expect((await play(visitId, turn.id)).status).toBe(409);
  });

  it("holds the audio when a check could not run", async () => {
    world.sarvam.on("/v2/systemone", () => Response.json({}, { status: 400 }));
    const visitId = await visitWithConsent();
    const turn = turnsIn(await talk(visitId, "doctor")).at(-1)!;
    expect(turn).toMatchObject({ status: "flagged", flags: [{ code: "unchecked" }] });
    expect((await play(visitId, turn.id)).status).toBe(409);
  });

  it("skips translation when both speak the same language", async () => {
    const visitId = await visitWithConsent("hi-IN");
    expect(turnsIn(await talk(visitId, "doctor"))).toMatchObject([{ status: "passed", translated_text: null }]);
    expect(world.sarvam.callsTo("/v2/chat/completions")).toHaveLength(0);
  });

  it("creates each phrasebook clip once", async () => {
    const visitId = await visitWithConsent();
    for (let i = 0; i < 2; i += 1) {
      const { turn } = await body<{ turn: TurnRow }>(await phrases.POST(post({ phraseId: "q13" }), withParams({ visitId })));
      expect(turn).toMatchObject({ source_text: "क्या बुखार है?", translated_text: "காய்ச்சல் இருக்கிறதா?" });
      expect((await play(visitId, turn.id)).status).toBe(200);
    }
    expect(world.sarvam.callsTo("/text-to-speech")).toHaveLength(1);
  });
});

describe("general advice", () => {
  const save = (visitId: string, text: string) => advice.PUT(clinicRequest("PUT", { text }), withParams({ visitId }));

  it("cannot be approved until its translation passes, and blocks the prescription until then", async () => {
    const visitId = await newVisit();
    const row = await dictated(visitId);
    await confirm(visitId, []);
    await approve(visitId, row);
    world.sarvam.on("/v2/systemone", (call) => prismAnswers(call, { meaning: 0.2 }));
    expect((await body<PrescriptionView>(await save(visitId, "2 लीटर पानी पिएँ"))).prescription).toMatchObject({ advice_status: "flagged" });
    expect((await adviceApproval.POST(post(), withParams({ visitId }))).status).toBe(409);
    expect((await approval.POST(post(), withParams({ visitId }))).status).toBe(409);

    world.sarvam.on("/v2/systemone", (call) => prismAnswers(call));
    await save(visitId, "2 लीटर पानी पिएँ");
    expect((await approval.POST(post(), withParams({ visitId }))).status).toBe(409);
    expect((await adviceApproval.POST(post(), withParams({ visitId }))).status).toBe(200);
    const { token } = await body<{ token: string }>(await approval.POST(post(), withParams({ visitId })));
    expect((await readyView(token)).advice).toEqual({ original: "2 लीटर पानी पिएँ", text: "translated 2" });
  });

  it("refuses doses", async () => {
    expect((await save(await newVisit(), "Dolo 650 रात को लें")).status).toBe(422);
    expect(world.sarvam.calls).toHaveLength(0);
  });
});

describe("patient link and audio", () => {
  it("stores only a hash of a 32-byte token and expires after 30 days", async () => {
    const { visitId, token } = await approvedVisit();
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    const { rows } = await world.supabase.db.query<{ share_token_hash: string; days: number }>(
      "select share_token_hash, round(extract(epoch from share_expires_at - now()) / 86400)::int as days from encounters where id = $1", [visitId],
    );
    expect(rows[0]?.share_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.days).toBe(30);
    const dump = await world.supabase.db.query("select to_jsonb(e) from encounters e union all select to_jsonb(a) from audit_log a");
    expect(JSON.stringify(dump.rows)).not.toContain(token);

    await world.supabase.db.query("update encounters set share_expires_at = now() - interval '1 second' where id = $1", [visitId]);
    expect((await open(token)).state).toBe("unavailable");
  });

  it("stops the old link when a new one is made", async () => {
    const { visitId, token } = await approvedVisit();
    const next = await body<{ token: string }>(await link.POST(post(), withParams({ visitId })));
    expect((await open(token)).state).toBe("unavailable");
    expect((await open(next.token)).state).toBe("ready");
    expect((await open("guess")).state).toBe("unavailable");
  });

  it("never makes the same clip twice, even for parallel requests", async () => {
    await world.supabase.db.exec("delete from patient_audio");
    const { visitId } = await approvedVisit();
    await Promise.all([1, 2, 3].map(() => audio.POST(post(), withParams({ visitId }))));
    expect(world.sarvam.callsTo("/text-to-speech")).toHaveLength(1);
  });

  it("makes no audio for a line that does not fit, and shows the doctor's words", async () => {
    const visitId = await newVisit();
    const row = await dictated(visitId);
    await confirm(visitId, []);
    await approve(visitId, row, {
      medicine_generic: "Clotrimazole", form: "cream", strength: "1%", dose_qty: null, food: null, source_text: "दिन में दो बार लगाएँ",
    });
    const { token } = await body<{ token: string }>(await approval.POST(post(), withParams({ visitId })));
    const { clips } = await body<{ clips: { state: string }[] }>(await audio.POST(post(), withParams({ visitId })));
    expect(clips.map((clip) => clip.state)).toEqual(["none"]);
    expect(world.sarvam.callsTo("/text-to-speech")).toHaveLength(0);
    const patient = await readyView(token);
    expect(patient.lines[0]?.explanation).toEqual({ kind: "original", text: "दिन में दो बार लगाएँ" });
    expect((await patientAudio.GET(new Request("https://app.test"), withParams({ token, clipId: patient.lines[0]!.id }))).status).toBe(404);
  });

  it("can try again after the voice service fails", async () => {
    await world.supabase.db.exec("delete from patient_audio");
    const { visitId } = await approvedVisit();
    world.sarvam.on("/text-to-speech", () => Response.json({}, { status: 402 }));
    const failed = await body<{ clips: { state: string; problem: string }[] }>(await audio.POST(post(), withParams({ visitId })));
    expect(failed.clips[0]).toMatchObject({ state: "failed", problem: expect.stringContaining("out of credits") });
    world.sarvam.on("/text-to-speech", () => ({ audios: ["AAAA"] }));
    const { clips } = await body<{ clips: { state: string }[] }>(await audio.POST(post(), withParams({ visitId })));
    expect(clips[0]?.state).toBe("ready");
  });

  it("deletes a visit with its audio", async () => {
    await world.supabase.db.exec("delete from patient_audio");
    world.supabase.files.clear();
    const { visitId, token } = await approvedVisit();
    await audio.POST(post(), withParams({ visitId }));
    expect(world.supabase.files.size).toBe(1);
    expect((await visit.DELETE(clinicRequest("DELETE"), withParams({ visitId }))).status).toBe(200);
    expect(world.supabase.files.size).toBe(0);
    expect((await open(token)).state).toBe("unavailable");
  });
});

describe("access and cost", () => {
  const login = (code: string, address = "1.1.1.1") =>
    session.POST(new Request("https://app.test", { method: "POST", headers: { "x-forwarded-for": address }, body: JSON.stringify({ code }) }));

  it("rejects every clinic request without a valid session", async () => {
    const visitId = await newVisit();
    expect((await items.GET(clinicRequest("GET", undefined, false), withParams({ visitId }))).status).toBe(401);
    expect((await dictation.POST(clinicRequest("POST", recording(), false), withParams({ visitId }))).status).toBe(401);
    process.env.ACCESS_CODE = "a-different-code";
    expect((await items.GET(clinicRequest("GET"), withParams({ visitId }))).status).toBe(401);
  });

  it("limits repeated wrong codes, even the right one after that", async () => {
    for (let i = 0; i < 5; i += 1) expect((await login("wrong")).status).toBe(401);
    expect((await login(TEST_ENV.ACCESS_CODE)).status).toBe(429);
    expect((await login(TEST_ENV.ACCESS_CODE, "2.2.2.2")).status).toBe(200);
    expect(jar.get("vanirx_session")).toMatch(/^\d+\.[\w-]{43}$/);
  });

  it("stops live calls at the daily limit with a clear message", async () => {
    process.env.DAILY_CALL_LIMIT = "1";
    const visitId = await newVisit();
    const events = await readEvents<{ type: string; message?: string }>(await dictation.POST(post(recording()), withParams({ visitId })));
    expect(events.at(-1)).toMatchObject({ type: "error", message: expect.stringContaining("limit for live calls") });
    expect(world.sarvam.calls).toHaveLength(1);
  });

  it("names missing settings without showing any value", async () => {
    delete process.env.SARVAM_API_KEY;
    process.env.SESSION_SECRET = "too-short-value";
    const response = await items.GET(clinicRequest("GET"), withParams({ visitId: crypto.randomUUID() }));
    const { error } = await body<{ error: string }>(response);
    expect(response.status).toBe(503);
    expect(error).toContain("SARVAM_API_KEY is not set");
    expect(error).toContain("SESSION_SECRET");
    expect(error).not.toContain("too-short-value");
  });
});
