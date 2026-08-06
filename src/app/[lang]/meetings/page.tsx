"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function MeetingsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/collaboration?tab=calendar");
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center p-8 text-neutral-400 font-bold text-sm">
      회사 달력 페이지로 이동 중...
    </div>
  );
}
