import React from "react";
import { LoginCard } from "./components/LoginCard";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <LoginCard />
    </main>
  );
}
