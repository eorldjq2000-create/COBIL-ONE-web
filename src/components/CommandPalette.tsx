"use client";

import dynamic from "next/dynamic";

const LocalAiCommandPalette = dynamic(
  () => import("./LocalAiCommandPalette"),
  { ssr: false }
);

export default function CommandPalette() {
  return <LocalAiCommandPalette />;
}
