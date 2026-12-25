"use client";

import { useId, useState, type Ref } from "react";
import { searchMedicines, type MedicineMatch } from "@/lib/rx/medicines";
import { inputClass } from "../ui";

interface MedicineSearchProps {
  id: string;
  describedBy?: string;
  value: string;
  inputRef?: Ref<HTMLInputElement>;
  onChoose: (match: MedicineMatch) => void;
}

/** Only a choice from the list counts. Typed text on its own is thrown away, and no match is preselected. */
export function MedicineSearch({ id, describedBy, value, inputRef, onChoose }: MedicineSearchProps) {
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const matches = query ? searchMedicines(query, 6, 0.4) : [];
  const open = query !== null && query.trim() !== "";

  function choose(match: MedicineMatch) {
    onChoose(match);
    setQuery(null);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index < 0 && step < 0 ? matches.length - 1 : (index + step + matches.length) % Math.max(1, matches.length)));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const match = matches[active];
      if (match) choose(match);
    } else if (event.key === "Escape") {
      setQuery(null);
    }
  }

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        aria-describedby={describedBy}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Type a name or brand"
        className={`${inputClass} font-semibold`}
        value={query ?? value}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(-1);
        }}
        onFocus={(event) => event.target.select()}
        onBlur={() => setQuery(null)}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Medicines"
          className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-button border border-muted bg-surface"
        >
          {matches.length === 0 && <li className="px-4 py-2 text-muted">No medicine in the list matches this.</li>}
          {matches.map((match, index) => (
            <li
              key={match.medicine.generic}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={`flex min-h-12 cursor-pointer flex-col justify-center px-4 py-1 ${index === active ? "bg-panel" : ""}`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(match)}
            >
              <span className="font-semibold">{match.medicine.generic}</span>
              {(match.brand ?? match.medicine.brands.length > 0) && (
                <span className="text-small text-muted">{match.brand ?? `Brands: ${match.medicine.brands.join(", ")}`}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
