import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, getBackupBucket } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { exportCompanyData } from "@/lib/backup/exportCompanyData";

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { role, company_code, user_name, name } = auth.userData;

    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const backupsRef = adminDb.collection("Companies").doc(company_code).collection("Backups");

    // KST 기준 오늘 시작 시각 (UTC+9)
    const now = new Date();
    const kstOffset = 9 * 60 * 60 * 1000;
    const kstDate = new Date(now.getTime() + kstOffset);
    const startOfKstDay = new Date(Date.UTC(kstDate.getUTCFullYear(), kstDate.getUTCMonth(), kstDate.getUTCDate()) - kstOffset);

    // 회사당 하루 3회 레이트 리밋 검사 (거부 시 쓰기 0회)
    const todayBackupsSnap = await backupsRef.where("created_at", ">=", startOfKstDay).get();
    if (todayBackupsSnap.docs.length >= 3) {
      return NextResponse.json({ error: 'DAILY_BACKUP_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const backupId = `bk_${Date.now()}`;
    const backupDocRef = backupsRef.doc(backupId);

    // 1. PROCESSING 상태 기록
    await backupDocRef.set({
      id: backupId,
      status: "PROCESSING",
      requested_by: auth.uid,
      requested_by_name: user_name || name || '관리자',
      created_at: new Date(),
      updated_at: new Date(),
    });

    try {
      // 2. exportCompanyData 실행
      const result = await exportCompanyData(company_code, backupId);

      // 3. 1시간 유효 서명 다운로드 URL 생성
      let downloadUrl = '';
      try {
        const bucket = getBackupBucket();
        const file = bucket.file(result.filePath);
        const [signedUrl] = await file.getSignedUrl({
          action: 'read',
          expires: Date.now() + 60 * 60 * 1000,
        });
        downloadUrl = signedUrl;
      } catch (err: any) {
        console.warn('Failed to generate signed url for backup:', err?.message || err);
      }

      // 4. SUCCESS 기록
      await backupDocRef.update({
        status: "SUCCESS",
        total_count: result.totalCount,
        total_bytes: result.totalBytes,
        counts_by_collection: result.countsByCollection,
        s3_path: result.filePath,
        file_path: result.filePath,
        updated_at: new Date(),
      });

      return NextResponse.json({
        success: true,
        backup: {
          id: backupId,
          status: "SUCCESS",
          total_count: result.totalCount,
          total_bytes: result.totalBytes,
          file_path: result.filePath,
        },
        download_url: downloadUrl,
      }, { status: 200 });

    } catch (exportErr: any) {
      // 실패 시 FAILED 기록 + 오류 요약 (스택 금지)
      const errorSummary = exportErr?.message ? String(exportErr.message).slice(0, 200) : 'Export failed';
      await backupDocRef.update({
        status: "FAILED",
        error_summary: errorSummary,
        updated_at: new Date(),
      });
      const errorMsg = (exportErr instanceof Error && exportErr.message === '문서 수 상한 초과')
        ? '문서 수 상한 초과'
        : '백업 생성 중 서버 오류가 발생했습니다.';
      return apiError(exportErr, errorMsg, 500);
    }

  } catch (error: any) {
    return apiError(error, '백업 처리 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { role, company_code } = auth.userData;

    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const backupsRef = adminDb.collection("Companies").doc(company_code).collection("Backups");
    const snapshot = await backupsRef.orderBy("created_at", "desc").limit(20).get();

    let bucket: any = null;
    try {
      bucket = getBackupBucket();
    } catch {
      // bucket unavailable in test/env
    }

    const backups = await Promise.all(snapshot.docs.map(async doc => {
      const data = doc.data();
      const filePath = data.file_path || data.s3_path;
      let downloadUrl: string | null = null;

      if (data.status === 'SUCCESS' && filePath && bucket) {
        try {
          const file = bucket.file(filePath);
          const [url] = await file.getSignedUrl({
            action: 'read',
            expires: Date.now() + 60 * 60 * 1000,
          });
          downloadUrl = url;
        } catch {
          // ignore signed url error
        }
      }

      return {
        id: doc.id,
        status: data.status,
        requested_by: data.requested_by,
        requested_by_name: data.requested_by_name,
        created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : data.created_at,
        updated_at: data.updated_at?.toDate ? data.updated_at.toDate().toISOString() : data.updated_at,
        s3_path: filePath || '',
        file_path: filePath || '',
        total_count: data.total_count ?? 0,
        total_bytes: data.total_bytes ?? 0,
        download_url: downloadUrl,
      };
    }));

    return NextResponse.json({ backups });
  } catch (error: any) {
    return apiError(error, '백업 목록 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
