import { z } from 'zod';

export const MAX_IMAGE_BYTES = 200 * 1024; // 200KB

export function getBase64ByteLength(base64: string): number {
  const clean = base64.replace(/\s/g, '');
  if (!clean) return 0;
  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;
  return Math.floor((clean.length * 3) / 4) - padding;
}

export const imageBase64DataUrlSchema = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v?.trim() ? v.trim() : undefined))
  .pipe(
    z
      .string()
      .refine(
        (val) => /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.test(val),
        'PNG, JPEG, WebP 형식의 이미지 데이터 URL이어야 합니다.'
      )
      .refine((val) => {
        const parts = val.split(';base64,');
        if (parts.length < 2) return false;
        return getBase64ByteLength(parts[1]) <= MAX_IMAGE_BYTES;
      }, '이미지 크기는 최대 200KB 이하여야 합니다.')
      .optional()
  );

export const documentProfileSchema = z.object({
  company_name: z
    .string()
    .min(1, '회사명을 입력해주세요.')
    .max(60, '회사명은 최대 60자입니다.')
    .trim(),
  biz_no: z
    .string()
    .optional()
    .nullable()
    .transform((val) => {
      if (!val) return undefined;
      const digits = val.replace(/[^0-9]/g, '');
      return digits.length > 0 ? digits : undefined;
    })
    .pipe(
      z
        .string()
        .regex(/^\d{10}$/, '사업자등록번호는 10자리 숫자여야 합니다.')
        .optional()
    ),
  ceo_name: z
    .string()
    .max(30, '대표자명은 최대 30자입니다.')
    .optional()
    .nullable()
    .transform((v) => (v?.trim() ? v.trim() : undefined)),
  address: z
    .string()
    .max(120, '주소는 최대 120자입니다.')
    .optional()
    .nullable()
    .transform((v) => (v?.trim() ? v.trim() : undefined)),
  phone: z
    .string()
    .max(30, '연락처는 최대 30자입니다.')
    .optional()
    .nullable()
    .transform((v) => (v?.trim() ? v.trim() : undefined)),
  email: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v?.trim() ? v.trim() : undefined))
    .pipe(z.string().email('올바른 이메일 형식이 아닙니다.').optional()),
  logo_data_url: imageBase64DataUrlSchema,
  seal_data_url: imageBase64DataUrlSchema,
});

export type DocumentProfile = z.infer<typeof documentProfileSchema>;
export type DocumentProfileInput = z.input<typeof documentProfileSchema>;

export function formatBizNo(bizNo?: string | null): string {
  if (!bizNo) return '';
  const digits = bizNo.replace(/[^0-9]/g, '');
  if (digits.length !== 10) return bizNo;
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}

export function resizeImageToDataUrl(
  file: File,
  maxDim = 400
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const raw = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(raw);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = reject;
      img.src = raw;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
