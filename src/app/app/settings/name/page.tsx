"use client";

import { useRouter } from "next/navigation";
import { NameForm } from "@/components/NameForm";
import { SettingsPage } from "@/components/Settings";

export default function NameSettings() {
  const router = useRouter();
  return (
    <SettingsPage title="Your name" intro="We use it in your emails and to fill in who the calls are from.">
      <section className="card p-6">
        <NameForm submitLabel="Save" onSaved={() => router.push("/app/settings")} />
      </section>
    </SettingsPage>
  );
}
