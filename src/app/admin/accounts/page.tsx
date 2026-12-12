"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/AccountMenu";
import { AdminGate, AdminHeading } from "@/components/AdminGate";
import { backend, friendlyError } from "@/lib/backend";
import { when } from "@/lib/format";

type AccountRow = {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  created_at: string | null;
  banned: boolean;
  admin: boolean;
  credits: number;
  people: number;
  active_people: number;
  calls_30d: number;
  last_call_at: string | null;
  urgent_30d: number;
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "using", label: "Calling someone" },
  { id: "idle", label: "Not set up" },
  { id: "urgent", label: "Urgent alerts" },
  { id: "broke", label: "No calls left" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

async function fetchAccounts() {
  const { data, error } = await backend().rpc("admin_accounts");
  if (error) throw new Error(friendlyError(error));
  return data as AccountRow[];
}

function Accounts() {
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  function reload() {
    setError("");
    fetchAccounts().then(setRows, (e: Error) => setError(e.message));
  }

  useEffect(() => {
    let alive = true;
    fetchAccounts().then(
      (r) => alive && setRows(r),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      if (q && !`${r.email ?? ""} ${r.name ?? ""}`.toLowerCase().includes(q)) return false;
      if (filter === "using") return r.active_people > 0;
      if (filter === "idle") return r.people === 0;
      if (filter === "urgent") return r.urgent_30d > 0;
      if (filter === "broke") return r.credits <= 0;
      return true;
    });
  }, [rows, query, filter]);

  return (
    <div className="space-y-8">
      <AdminHeading title="Accounts">
        <button className="btn-ghost" onClick={reload}>
          Refresh
        </button>
      </AdminHeading>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="field max-w-md flex-1"
          placeholder="Search by email or name"
          aria-label="Search accounts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
                filter === f.id ? "seg-on" : "bg-sunken text-ink-2 hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-[var(--radius-control)] bg-urgent-soft px-4 py-3 text-sm text-urgent">
          {error}
        </p>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[62rem] text-left text-sm">
          <thead className="text-muted">
            <tr>
              {["Account", "Joined", "Calls left", "People", "Calls, 30 days", "Last call", "Urgent, 30 days"].map((h) => (
                <th key={h} className="px-5 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows === null && !error && (
              <tr>
                <td colSpan={7} className="px-5 py-6 text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {rows !== null && shown.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-6 text-muted">
                  No accounts match.
                </td>
              </tr>
            )}
            {shown.map((r) => (
              <tr key={r.id} className="transition hover:bg-sunken/60">
                <td className="px-5 py-3">
                  <Link href={`/admin/accounts/${r.id}`} className="flex items-center gap-3">
                    <Avatar user={{ id: r.id, email: r.email ?? "?", name: r.name, image: r.image }} size="sm" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-semibold">{r.email ?? "Not synced yet"}</span>
                        {r.admin && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold">Admin</span>}
                        {r.banned && (
                          <span className="rounded-full bg-urgent-soft px-2 py-0.5 text-xs font-semibold text-urgent">Banned</span>
                        )}
                      </span>
                      {r.name && <span className="block truncate text-muted">{r.name}</span>}
                    </span>
                  </Link>
                </td>
                <td className="px-5 py-3 whitespace-nowrap">{r.created_at ? when(r.created_at) : ""}</td>
                <td className={`px-5 py-3 tabular-nums ${r.credits <= 0 ? "font-semibold text-urgent" : ""}`}>{r.credits}</td>
                <td className="px-5 py-3 tabular-nums">
                  {r.people}
                  {r.people > 0 && <span className="text-muted"> ({r.active_people} active)</span>}
                </td>
                <td className="px-5 py-3 tabular-nums">{r.calls_30d}</td>
                <td className="px-5 py-3 whitespace-nowrap">{r.last_call_at ? when(r.last_call_at) : ""}</td>
                <td className={`px-5 py-3 tabular-nums ${r.urgent_30d > 0 ? "font-semibold text-urgent" : ""}`}>
                  {r.urgent_30d}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows !== null && (
        <p className="text-sm text-muted">
          {shown.length} of {rows.length} accounts. New sign-ups appear within a minute.
        </p>
      )}
    </div>
  );
}

export default function AccountsPage() {
  return (
    <AdminGate>
      <Accounts />
    </AdminGate>
  );
}
