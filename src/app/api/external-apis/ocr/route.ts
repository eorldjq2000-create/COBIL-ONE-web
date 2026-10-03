import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rateLimit';

export interface OcrFieldItem {
  name: string; // e.g. '승인번호', '공급가액', '부가세', '대표자명', '상호명'
  value: string;
  confidence: number;
}

export interface OcrResultData {
  documentType: 'TAX_INVOICE' | 'RECEIPT' | 'BUSINESS_CARD' | 'DELIVERY_SLIP';
  vendorName?: string;
  bizNo?: string;
  totalAmount?: number;
  taxAmount?: number;
  date?: string;
  fields: OcrFieldItem[];
  rawText: string;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }

    const rateLimit = await checkRateLimit(`extapi_ocr_${auth.uid}`, 30, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: 'OCR_MOVED', message: '영수증 인식은 전표 화면의 OCR 스캔을 이용해 주세요.' },
      { status: 501 }
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, message: err instanceof Error ? err.message : '서버 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
