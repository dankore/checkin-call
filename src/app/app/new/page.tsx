"use client";

import Link from "next/link";
import { PersonForm } from "@/components/PersonForm";

export default function NewPerson() {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/app" className="btn-quiet text-muted">
          ← Back
        </Link>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-[-0.012em]">New check-in</h1>
        <p className="mt-1 text-muted">
          On the first call we explain who set it up and ask them to agree. Nothing is saved until they do.
        </p>
      </div>
      <PersonForm />
    </div>
  );
}
