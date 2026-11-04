import React from "react";
import CompanyCalendar from "./CompanyCalendar";

export function CollabCalendarSection() {
  return (
    <section
      id="collab-calendar"
      className="w-full shrink-0"
    >
      <main className="w-full max-w-7xl mx-auto p-4 md:p-8">
        <CompanyCalendar />
      </main>
    </section>
  );
}
