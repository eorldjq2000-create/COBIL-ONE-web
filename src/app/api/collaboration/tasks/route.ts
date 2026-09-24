import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { isLeaderOrMaster } from "@/lib/noticePermission";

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
        created_by: auth.userData.user_name || "담당자",
        created_by_uid: auth.uid,
      });

    return NextResponse.json({ success: true, id: docRef.id }, { status: 200 });
  } catch (error: any) {
    return apiError(error);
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
    const taskRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Tasks")
      .doc(taskId);

    const taskDoc = await taskRef.get();
    if (!taskDoc.exists) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const taskData = taskDoc.data();
    const userName = auth.userData.user_name;
    const uid = auth.uid;

    const hasUidField = Boolean(taskData?.created_by_uid || taskData?.uid || taskData?.assignee_uid);

    let isCreator = false;
    let isAssignee = false;

    if (hasUidField) {
      isCreator = Boolean(
        (taskData?.created_by_uid && taskData.created_by_uid === uid) ||
        (taskData?.uid && taskData.uid === uid)
      );
      isAssignee = Boolean(
        taskData?.assignee_uid && taskData.assignee_uid === uid
      );
    } else {
      isCreator = Boolean(
        taskData?.created_by && (taskData.created_by === userName || taskData.created_by === uid)
      );
      isAssignee = Boolean(
        taskData?.assignee && (taskData.assignee === userName || taskData.assignee === uid)
      );
    }

    const isPrivileged = isLeaderOrMaster(auth.userData);

    if (!isCreator && !isAssignee && !isPrivileged) {
      return NextResponse.json(
        { error: "Forbidden: 작업 작성자, 담당자 또는 팀장급 이상만 상태를 변경할 수 있습니다" },
        { status: 403 }
      );
    }

    await taskRef.update({
      status: nextStatus,
      updated_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    return apiError(error);
  }
}
