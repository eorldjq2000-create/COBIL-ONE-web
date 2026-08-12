"use client";

import { useState } from "react";
import { collection, writeBatch, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export type ExcelDataType = "items" | "entries" | "clients" | null;

export function useExcelUploader() {
  const { appUser } = useAuth();
  const [excelData, setExcelData] = useState<any[]>([]);
  const [fileName, setFileName] = useState<string>("");
  const [detectedType, setDetectedType] = useState<ExcelDataType>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  // 엑셀 파싱 함수
  const parseExcelFile = (file: File): Promise<any[]> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = e.target?.result;
          if (!data) throw new Error("파일 읽기 실패");
          const XLSX = await import("xlsx");
          const workbook = XLSX.read(data, { type: "binary" });
          const sheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[sheetName];
          const json = XLSX.utils.sheet_to_json(sheet);
          setExcelData(json);
          setFileName(file.name);
          resolve(json);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = (err) => reject(err);
      reader.readAsBinaryString(file);
    });
  };

  // 파이어베이스 일괄 자동 업로드 처리
  const uploadToFirebase = async (): Promise<boolean> => {
    if (!appUser?.company_code) {
      toast.error("소속 회사 코드가 없어 업로드할 수 없습니다.");
      return false;
    }
    if (excelData.length === 0 || !detectedType) {
      toast.error("업로드할 엑셀 데이터가 구성되지 않았습니다.");
      return false;
    }

    setIsUploading(true);
    const cc = appUser.company_code;
    const batch = writeBatch(db);

    try {
      excelData.forEach((row: any) => {
        let collectionName = "";
        let payload: any = {};

        // 엑셀 분석된 분류 타입에 따라 적재 필드 표준 매핑
        if (detectedType === "items") {
          collectionName = "Items";
          payload = {
            item_name: row["자재명"] || row["품목명"] || row["이름"] || "미지정 자재",
            spec: row["규격"] || row["사이즈"] || "-",
            quantity: Number(row["현재고"] || row["수량"] || 0),
            safety_stock: Number(row["안전재고"] || 0),
            unit: row["단위"] || "EA",
            created_at: new Date().toISOString()
          };
        } else if (detectedType === "entries") {
          collectionName = "JournalEntries";
          payload = {
            date: row["날짜"] || row["전표일자"] || new Date().toISOString().slice(0, 10),
            description: row["적요"] || row["내용"] || "엑셀 일괄 등록",
            debit: Number(row["차변"] || row["입금"] || 0),
            credit: Number(row["대변"] || row["출금"] || 0),
            account_code: String(row["계정과목코드"] || row["계정코드"] || "101"),
            created_at: new Date().toISOString()
          };
        } else if (detectedType === "clients") {
          collectionName = "Clients";
          payload = {
            client_name: row["거래처명"] || row["상호"] || "미지정 거래처",
            ceo: row["대표자"] || row["대표"] || "-",
            biz_no: row["사업자번호"] || row["사업자등록번호"] || "-",
            phone: row["연락처"] || row["전화번호"] || "-",
            created_at: new Date().toISOString()
          };
        }

        if (collectionName) {
          const newDocRef = doc(collection(db, "Companies", cc, collectionName));
          batch.set(newDocRef, payload);
        }
      });

      await batch.commit();
      toast.success(`총 ${excelData.length}건의 데이터가 [${
        detectedType === "items" ? "자재 대장" : detectedType === "entries" ? "일반전표" : "거래처 관리"
      }]에 일괄 업로드되었습니다.`);
      
      // 업로드 후 리셋
      setExcelData([]);
      setFileName("");
      setDetectedType(null);
      return true;
    } catch (err) {
      console.error("엑셀 일괄 업로드 오류:", err);
      toast.error("파이어베이스 일괄 적재 중 오류가 발생했습니다.");
      return false;
    } finally {
      setIsUploading(false);
    }
  };

  const handleReset = () => {
    setExcelData([]);
    setFileName("");
    setDetectedType(null);
  };

  return {
    excelData,
    fileName,
    detectedType,
    setDetectedType,
    isUploading,
    parseExcelFile,
    uploadToFirebase,
    handleReset
  };
}
