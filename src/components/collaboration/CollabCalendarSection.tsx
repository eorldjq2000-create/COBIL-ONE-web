"use client";

import React from "react";
import CompanyCalendar from "./CompanyCalendar";

export function CollabCalendarSection() {
  return (
    <section
      id="collab-calendar"
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8">
        <CompanyCalendar />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
