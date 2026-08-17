import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

// POST: 협업 태스크 신규 생성
export async function POST(request: NextRequest) {
  const auth = await verifyUser(request);
  if (auth.error || !auth.userData) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const company_code = auth.userData.company_code;
  if (!company_code) {
    return NextResponse.json({ error: "No company associated" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const { title, assignee, dueDate, branch_id } = body;

    if (!title?.trim()) {
      return NextResponse.json({ error: "Task 제목을 입력해 주세요." }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docRef = await adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Tasks")
      .add({
        title: title.trim(),
        assignee: assignee || auth.userData.user_name || "담당자",
        dueDate: dueDate || "",
        branch_id: branch_id || "공통",
        status: "IN_PROGRESS",
        created_at: new Date().toISOString(),
      });

    return NextResponse.json({ success: true, id: docRef.id }, { status: 200 });
  } catch (error: unknown) {
    console.error("Collaboration Tasks POST error:", error);
    return NextResponse.json({ error: "Task 등록 중 오류가 발생했습니다." }, { status: 500 });
  }
}

// PATCH: 태스크 상태 변경
export async function PATCH(request: NextRequest) {
  const auth = await verifyUser(request);
  if (auth.error || !auth.userData) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const company_code = auth.userData.company_code;
  if (!company_code) {
    return NextResponse.json({ error: "No company associated" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const { taskId, nextStatus } = body;

    if (!taskId || !nextStatus) {
      return NextResponse.json({ error: "taskId 및 nextStatus가 필요합니다." }, { status: 400 });
    }

    const adminDb = getAdminDb();
    await adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Tasks")
      .doc(taskId)
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    console.error("Collaboration Tasks PATCH error:", error);
    return NextResponse.json({ error: "Task 상태 갱신 중 오류가 발생했습니다." }, { status: 500 });
  }
}
