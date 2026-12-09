import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/Logo";

export const metadata: Metadata = { title: "Offline · CheckIn Call" };

export default function Offline() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <Mark className="h-16 w-16" />
      <h1 className="mt-6 font-display text-4xl font-medium">You’re offline</h1>
      <p className="mt-3 max-w-sm text-ink-2">
        Your check-ins still go out on time. Reconnect to see the latest notes.
      </p>
      <Link href="/app" className="btn-primary mt-8">
        Try again
      </Link>
    </main>
  );
}
