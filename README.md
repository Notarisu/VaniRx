# VaniRx

**Prescriptions your patients can hear.**

A multilingual consultation and prescription tool for Indian doctors, built on Sarvam AI for the Sarvam Year-End Hackathon (Open Initiative track).

> **Prototype. Not for clinical use.** It uses invented patients only.

| | |
|---|---|
| Live app | _Link to be added_ |
| Demo video | _Link to be added_ |

"Try the demo" on the landing page is open to everyone. Live mode needs an access code, because it spends API credits.

## The problem

A doctor in India often sees patients who speak another language. The patient describes a problem through a relative or with gestures, and leaves with a prescription in English that they cannot read. "Twice a day after food" gets lost, and so can "I am allergic to penicillin".

Translation alone is not safe enough here. One dropped "not", or a 5 that becomes 50, can hurt someone. VaniRx is built around catching those mistakes and around the doctor approving everything the patient receives.

## How it works

One clinic visit, three steps:

1. **Talk.** Doctor and patient each speak their own language. Every turn is translated, translated back and checked. If a check fails on the doctor's words, the audio is held and the doctor is asked to rephrase. The original text always stays beside the translation.
2. **Prescribe.** The doctor dictates. The app drafts one card per medicine, leaves empty whatever was not said, checks each line in plain code, and waits for the doctor to approve every line.
3. **Explain.** The patient scans a QR code and hears each medicine explained in their language, with large text, replay buttons and a printable page.

```mermaid
flowchart TD
    subgraph Talk
        A[Speech] -->|Saaras v4| B[Text]
        B -->|Sarvam 105B| C[Translation]
        C -->|Sarvam Translate| D[Back-translation]
        D --> E{Numbers compared in code.<br/>Meaning compared by Prism.}
        E -->|Passed| F[Shown and spoken]
        E -->|Flagged| G[Held, doctor rephrases]
    end
    subgraph Prescribe
        H[Dictation] -->|Dictate| I[Clean text and corrections]
        I -->|Sarvam 105B| J[Draft lines, null if not said]
        J --> K{Checks in code:<br/>list, strength, form, duplicates,<br/>allergies, lookalike names}
        K --> L[Doctor approves every line]
    end
    subgraph Explain
        L --> M[Sentence built from a fixed template]
        M -->|Bulbul v4 Flash| N[One clip per medicine]
        N --> O[Patient page by QR code]
    end
    F --> H
    F -. allergies the patient mentioned .-> K
```

## Which Sarvam product does what

| Product | Job in VaniRx | Client | Used by |
|---|---|---|---|
| Saaras v4 | Turns each spoken turn into text | [`lib/sarvam/saaras.ts`](lib/sarvam/saaras.ts) | [`lib/talk/turns.ts`](lib/talk/turns.ts) |
| Dictate | Turns the doctor's dictation into clean text, with a short list of likely medicine names | [`lib/sarvam/dictate.ts`](lib/sarvam/dictate.ts) | [`lib/rx/vocabulary.ts`](lib/rx/vocabulary.ts), [`lib/prescriptions.ts`](lib/prescriptions.ts) |
| Sarvam 105B | Translates turns, turns dictation into fields, and suggests allergies from the patient's words | [`lib/sarvam/chat.ts`](lib/sarvam/chat.ts) | [`lib/talk/translate.ts`](lib/talk/translate.ts), [`lib/rx/extract.ts`](lib/rx/extract.ts), [`lib/rx/allergies.ts`](lib/rx/allergies.ts) |
| Sarvam Translate | Translates back, so that the translation can be compared with the original | [`lib/sarvam/translate.ts`](lib/sarvam/translate.ts) | [`lib/talk/translate.ts`](lib/talk/translate.ts) |
| Sarvam Prism | Gives the probability that the meaning survived: negation, stop or start, amounts, timing, body side | [`lib/sarvam/prism.ts`](lib/sarvam/prism.ts) | [`lib/talk/checks.ts`](lib/talk/checks.ts) |
| Bulbul v4 Flash | Speaks translations, phrasebook questions and medicine instructions | [`lib/sarvam/bulbul.ts`](lib/sarvam/bulbul.ts) | [`lib/clips.ts`](lib/clips.ts), [`lib/explain.ts`](lib/explain.ts) |

All calls go over HTTP from the server. Timeouts, retries and plain error messages are in [`lib/sarvam/http.ts`](lib/sarvam/http.ts).

## Languages

| Who | Languages |
|---|---|
| Doctor | English, Hindi |
| Patient | Hindi, Tamil, Bengali |

Languages, voices and the meaning threshold are set in [`lib/config.ts`](lib/config.ts). A language that Bulbul cannot speak appears by itself once a complete set of human recordings is added.

The patient sentences and phrasebook questions were drafted with AI and have not been checked by a fluent speaker. Until they are, the app labels them "Draft wording".

## Safety rules

- Nothing reaches the patient until the doctor has approved every line. The database also refuses changes to an approved line.
- AI never writes a dosage sentence. Code builds it from the approved fields with fixed templates in [`lib/templates`](lib/templates).
- A detail the doctor did not say stays empty and is asked for. The model must quote the dictation for every detail, and code drops any detail without a matching quote.
- A medicine that is not in the list is never corrected automatically. The doctor picks from the three closest names or searches.
- An allergy conflict blocks approval. The doctor changes the medicine or types a reason, which is logged.
- "Once a day" does not say when. The app asks for the time of day instead of choosing one.
- A line that does not fit a template gets no audio. The patient sees the doctor's own words and "Please ask your doctor or pharmacist".
- General advice that contains a dose or a medicine name is refused, so that doses exist in one place only.
- The app contains no maximum doses and no drug interaction rules, because it has no checked source for them.

Privacy: recordings of the doctor and patient stay in memory and are never stored. Patient links are 32-byte random tokens, stored only as a hash, that expire after 30 days and are hidden from search engines. A visit and all its data can be deleted with one button.

## Evaluation

30 scripted dictations are scored on medicine, strength and schedule. 40 risky sentences cover negation, stop or start, numbers and body side. Each risky sentence is also tested with a dangerous mistake planted in it, to see whether the checks notice.

<!-- eval:start -->
Not run yet
<!-- eval:end -->

Every failure is listed in [`eval/results.md`](eval/results.md).

## Known limits

- **Medicine data is demo data.** [`data/medicines.json`](data/medicines.json) holds 143 common generics. It has not been checked by a pharmacist.
- Allergy checks compare allergy classes only. They do not know about cross-reactions between classes. If an allergy cannot be matched to the list, the app says that it cannot check it.
- Back-translation can miss a mistake that both translations share, and it can flag a translation that was fine.
- Spoken instructions cover tablets, capsules, syrups, suspensions, sachets and inhalers taken daily or when needed. Creams, drops, sprays, injections and weekly doses are shown as text only.
- A line holds one amount per dose. "Two in the morning and one at night" has to be two lines.
- Synthetic voices are easier to understand than real people in a noisy clinic, so an evaluation with synthetic voices will look better than real use.
- The access code is shared. There are no separate doctor accounts, and registration numbers are not verified.

## Run it

You need Node.js 22 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The landing page and the demo work without any keys.

For live mode, copy `.env.example` to `.env.local`, fill in the values, and run `supabase/schema.sql` in the SQL editor of a Supabase project.

| Command | What it does |
|---|---|
| `npm run check:keys` | Makes one tiny call per service and prints OK or the reason it failed |
| `npm run make-demo` | Runs the demo story once with real calls and saves it for "Try the demo" |
| `npm run eval` | Runs the evaluation and updates `eval/results.md` and this file |
| `npm test` | Runs the tests with mocked Sarvam and Supabase responses |
| `npm run lint`, `npm run typecheck`, `npm run build` | Code checks and the production build |

Built with Next.js, TypeScript, Tailwind CSS, Zod, Vitest and Supabase. Hosted on Vercel.
