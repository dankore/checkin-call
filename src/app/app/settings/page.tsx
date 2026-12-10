"use client";

import { Avatar } from "@/components/AccountMenu";
import { useShell } from "@/components/AppShell";
import { InstallApp } from "@/components/InstallApp";
import { ModeSwitch } from "@/components/ModeSwitch";
import { SettingsGroup, SettingsLink, SettingsRow } from "@/components/Settings";
import { callsLeft, creditsText } from "@/lib/format";

export default function SettingsHome() {
  const { user, admin, credits, signOut } = useShell();

  return (
    <div className="space-y-7">
      <h1 className="font-display text-4xl font-medium tracking-[-0.012em]">Settings</h1>

      <section className="card flex items-center gap-4 p-5">
        <Avatar user={user} size="lg" />
        <div className="min-w-0 flex-1">
          {user.name && <p className="truncate text-lg font-semibold">{user.name}</p>}
          <p className="truncate text-ink-2">{user.email}</p>
        </div>
        <button onClick={signOut} className="btn-ghost hidden sm:inline-flex">
          Sign out
        </button>
      </section>

      <div className="grid items-start gap-7 lg:grid-cols-2">
        <div className="space-y-7">
          <SettingsGroup title="Credits">
            <SettingsLink
              href="/app/settings/credits"
              title={credits ? creditsText(credits.balance) : "Credits"}
              body={
                !credits
                  ? "Balance, buy more, history"
                  : credits.balance <= 0
                    ? "Out of credits. Calls are paused."
                    : `About ${callsLeft(credits.balance)} calls left. Buy more or see history.`
              }
            />
            <SettingsLink href="/app/settings/texts" title="Text alerts" body="Get alerts by text too, or WhatsApp in Nigeria" />
          </SettingsGroup>

          <SettingsGroup title="Account">
            <SettingsLink href="/app/settings/name" title="Your name" body={user.name || "Add the name used in emails and on calls"} />
            <SettingsLink href="/app/settings/email" title="Email address" body={user.email} />
            <SettingsLink href="/app/settings/sign-in" title="Sign-in and devices" body="Email code, Google, where you’re signed in" />
          </SettingsGroup>

          <SettingsGroup title="App">
            <SettingsRow title="Appearance" body="Day or night. It starts in your device’s mode.">
              <ModeSwitch />
            </SettingsRow>
            <InstallApp />
            {admin && <SettingsLink href="/admin" title="Admin workspace" body="Accounts, usage, countries and the latest calls" />}
          </SettingsGroup>
        </div>

        <div className="space-y-7">
          <SettingsGroup title="Your data">
            <SettingsLink href="/app/settings/data" title="Download your data" body="Everyone you call and every note, as a file" />
            <SettingsLink href="/app/settings/delete" title="Delete account" body="Remove your account and everything in it" danger />
          </SettingsGroup>

          <SettingsGroup title="About">
            <SettingsLink href="/" title="About CheckIn Call" body="How it works and how we keep people safe" />
            <SettingsLink href="/privacy" title="Privacy policy" />
            <SettingsLink href="/terms" title="Terms of service" />
            <SettingsLink href="mailto:checkin@dankore.com" title="Contact us" body="checkin@dankore.com" external />
          </SettingsGroup>
        </div>
      </div>

      <button onClick={signOut} className="btn-ghost w-full sm:hidden">
        Sign out
      </button>
    </div>
  );
}
