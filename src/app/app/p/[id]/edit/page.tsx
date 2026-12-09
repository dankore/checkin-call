"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PersonForm } from "@/components/PersonForm";
import { backend } from "@/lib/backend";
import type { Person } from "@/lib/types";

export default function EditPerson() {
  const { id } = useParams<{ id: string }>();
  const [person, setPerson] = useState<Person | null | undefined>(undefined);

  useEffect(() => {
    backend()
      .from("people")
      .select("*")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => setPerson((data as Person) ?? null));
  }, [id]);

  if (person === undefined) return <p className="text-muted">Loading…</p>;
  if (person === null) return <p>This check-in doesn’t exist, or it isn’t yours.</p>;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/app/p/${person.id}`} className="text-sm text-muted hover:text-brand">
          ← {person.name}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Edit {person.name}’s check-in</h1>
        <p className="mt-1 text-muted">Changing the phone number asks the new number for consent again.</p>
      </div>
      <PersonForm person={person} />
    </div>
  );
}
