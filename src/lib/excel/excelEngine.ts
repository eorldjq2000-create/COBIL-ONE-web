import { toast } from "sonner";

export async function loadExcelJsEngine(loadingToastId: string = "excel-load"): Promise<any> {
  if (typeof window === "undefined") return null;

  if (!(window as any).ExcelJS) {
    toast.loading("엑셀 엔진을 불러오는 중입니다...", { id: loadingToastId });
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"));
      document.head.appendChild(script);
    });
    toast.dismiss(loadingToastId);
  }

  const ExcelJS = (window as any).ExcelJS;
  if (!ExcelJS) throw new Error("ExcelJS 라이브러리를 찾을 수 없습니다.");
  return ExcelJS;
}
