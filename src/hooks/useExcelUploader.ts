"use client";

import { useState } from "react";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";

import { loadExcelJsEngine } from "@/lib/excel/excelEngine";
import { worksheetToJson } from "@/lib/excel/exceljsRead";
import { downloadJournalExcelTemplate } from "@/lib/finance/journalExcelTemplate";

export type ExcelDataType = "items" | "entries" | "clients" | null;

export interface UploadErrorDetail {
  row: number;
  reason: string;
}

export function useExcelUploader() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const [excelData, setExcelData] = useState<any[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [detectedType, setDetectedType] = useState<ExcelDataType>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadErrors, setUploadErrors] = useState<UploadErrorDetail[]>([]);

  // 엑셀 파싱 함수 (클라이언트 순수 파싱)
  const parseExcelFile = (file: File): Promise<any[]> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const arrayBuffer = e.target?.result;
          if (!arrayBuffer || !(arrayBuffer instanceof ArrayBuffer)) {
            throw new Error("파일 읽기 실패");
          }
          const ExcelJS = await loadExcelJsEngine("excel-load-uploader");
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(arrayBuffer);
          const worksheet = workbook.worksheets[0];
          const json = worksheet ? worksheetToJson(worksheet) : [];
          setExcelData(json);
          setFileName(file.name);
          resolve(json);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = (err) => reject(err);
      reader.readAsArrayBuffer(file);
    });
  };

  // 서버 API를 통한 일괄 안전 업로드 처리
  const uploadToFirebase = async (): Promise<boolean> => {
    if (!appUser?.company_code) {
      toast.error(t("소속 회사 코드가 없어 업로드할 수 없습니다."));
      return false;
    }
    if (excelData.length === 0 || !detectedType) {
      toast.error(t("업로드할 엑셀 데이터가 구성되지 않았습니다."));
      return false;
    }

    setIsUploading(true);
    setUploadErrors([]);

    try {
      let token: string | null = null;
      if (auth?.currentUser) {
        token = await auth.currentUser.getIdToken();
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const response = await fetch("/api/dashboard/excel-upload", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          fileName: fileName || "excel_upload.xlsx",
          detectedType,
          data: excelData,
        }),
      });

      const resData = await response.json();

      if (!response.ok) {
        if (Array.isArray(resData.errors) && resData.errors.length > 0) {
          setUploadErrors(resData.errors);
          const first = resData.errors[0];
          throw new Error(`${resData.error || t("전표 데이터에 오류가 있습니다.")} (${first.row}${t("행")}: ${first.reason})`);
        }
        throw new Error(resData.error || `${t("서버 에러")} (${response.status})`);
      }

      const typeLabel =
        detectedType === "items"
          ? t("자재 대장")
          : detectedType === "entries"
          ? t("일반전표")
          : t("거래처 관리");

      toast.success(
        resData.message || `총 ${excelData.length}건의 데이터가 [${typeLabel}]에 일괄 업로드되었습니다.`
      );

      // 업로드 후 상태 리셋
      setExcelData([]);
      setFileName("");
      setDetectedType(null);
      setUploadErrors([]);
      return true;
    } catch (err: any) {
      console.error("엑셀 일괄 업로드 오류:", err);
      toast.error(err.message || t("엑셀 데이터 서버 업로드 중 오류가 발생했습니다."));
      return false;
    } finally {
      setIsUploading(false);
    }
  };

  const downloadTemplate = async () => {
    try {
      await downloadJournalExcelTemplate();
      toast.success(t("전표 업로드 서식이 다운로드되었습니다."));
    } catch (err: any) {
      console.error("서식 다운로드 오류:", err);
      toast.error(t("서식 다운로드 중 오류가 발생했습니다."));
    }
  };

  const handleReset = () => {
    setExcelData([]);
    setFileName("");
    setDetectedType(null);
    setUploadErrors([]);
  };

  return {
    excelData,
    fileName,
    detectedType,
    setDetectedType,
    isUploading,
    uploadErrors,
    clearUploadErrors: () => setUploadErrors([]),
    downloadTemplate,
    parseExcelFile,
    uploadToFirebase,
    handleReset,
  };
}
