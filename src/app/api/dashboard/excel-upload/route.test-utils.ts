import { NextRequest } from "next/server";

export function createUploadRequest(payload: {
  fileName: string;
  detectedType: string;
  data: any[];
}): NextRequest {
  return new NextRequest("http://localhost/api/dashboard/excel-upload", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
