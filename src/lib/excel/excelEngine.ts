import { toast } from "sonner";

export async function loadExcelJsEngine(loadingToastId: string = "excel-load"): Promise<any> {
  if (typeof window === "undefined") return null;

  if ((window as any).ExcelJS) {
    return (window as any).ExcelJS;
  }

  toast.loading("엑셀 엔진을 불러오는 중입니다...", { id: loadingToastId });
  try {
    const mod = await import("exceljs");
    const engine = (mod as any).default ?? mod;
    (window as any).ExcelJS = engine;
    return engine;
  } finally {
    toast.dismiss(loadingToastId);
  }
}
