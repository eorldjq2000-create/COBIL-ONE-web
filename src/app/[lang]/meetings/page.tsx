import { redirect } from "next/navigation";

export default async function MeetingsPage({
  params,
}: {
  params: Promise<{ lang?: string }>;
}) {
  const resolvedParams = await params;
  const lang = resolvedParams?.lang || "ko";
  redirect(`/${lang}/collaboration?tab=calendar`);
}
