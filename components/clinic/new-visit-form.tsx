"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { DoctorRow } from "@/lib/db/records";
import type { LanguageCode } from "@/lib/languages";
import { Button, Card, Field, inputClass, languageLabel, Notice } from "../ui";
import { callApi, errorText } from "../api";

const SPECIALTY_NAMES: Record<string, string> = { ent: "Ear, nose and throat", general: "General medicine" };
const specialtyName = (id: string) => SPECIALTY_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

interface NewVisitFormProps {
  doctor: DoctorRow | null;
  specialties: readonly string[];
  doctorLanguages: readonly LanguageCode[];
  patientLanguages: readonly LanguageCode[];
}

export function NewVisitForm({ doctor, specialties, doctorLanguages, patientLanguages }: NewVisitFormProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setBusy(true);
    setProblem("");
    try {
      const { id } = await callApi<{ id: string }>("POST", "/api/clinic/visits", {
        doctor: {
          name: text("doctorName"),
          registration_number: text("registration"),
          specialty: text("specialty"),
          language: text("doctorLanguage"),
        },
        patient: { name: text("patientName"), age: text("age") ? Number(text("age")) : null, language: text("patientLanguage") },
      });
      router.push(`/clinic/${id}`);
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Card aria-labelledby="patient-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="patient-heading" className="text-card font-semibold">
            Patient
          </h2>
          <p className="text-small text-muted">Use an invented patient. Never enter a real person.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_112px]">
          <Field label="Name">
            {(props) => <input {...props} name="patientName" required maxLength={80} autoComplete="off" className={inputClass} />}
          </Field>
          <Field label="Age (optional)">
            {(props) => <input {...props} name="age" type="number" inputMode="numeric" min={0} max={120} className={inputClass} />}
          </Field>
        </div>
        <Field label="Patient speaks">
          {(props) => (
            <select {...props} name="patientLanguage" required defaultValue="" className={inputClass}>
              <option value="" disabled>
                Choose a language
              </option>
              {patientLanguages.map((code) => (
                <option key={code} value={code}>
                  {languageLabel(code)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </Card>

      <Card aria-labelledby="doctor-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="doctor-heading" className="text-card font-semibold">
            Doctor
          </h2>
          <p className="text-small text-muted">These details are printed on the prescription.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            {(props) => (
              <input {...props} name="doctorName" required maxLength={80} defaultValue={doctor?.name} className={inputClass} />
            )}
          </Field>
          <Field label="Registration number">
            {(props) => (
              <input
                {...props}
                name="registration"
                required
                maxLength={40}
                defaultValue={doctor?.registration_number}
                className={inputClass}
              />
            )}
          </Field>
          <Field label="Specialty">
            {(props) => (
              <select {...props} name="specialty" defaultValue={doctor?.specialty ?? "general"} className={inputClass}>
                {specialties.map((id) => (
                  <option key={id} value={id}>
                    {specialtyName(id)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Doctor speaks">
            {(props) => (
              <select {...props} name="doctorLanguage" defaultValue={doctor?.language ?? doctorLanguages[0]} className={inputClass}>
                {doctorLanguages.map((code) => (
                  <option key={code} value={code}>
                    {languageLabel(code)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </Card>

      {problem && (
        <Notice tone="error" title="The visit was not started" live>
          {problem}
        </Notice>
      )}
      <Button type="submit" size="large" busy={busy} className="sm:self-start">
        Start visit
      </Button>
    </form>
  );
}
