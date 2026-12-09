"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** The old Menu tab, kept so installed apps and bookmarks still land somewhere. */
export default function MenuMoved() {
  const router = useRouter();
  useEffect(() => router.replace("/app/settings"), [router]);
  return null;
}
