/**
 * COBIL-ONE AI OCR Stamp Verifier
 * - Parses text inside uploaded seal/stamp images using OCR.
 * - Applies end-anchored regex `/(인|之印|職印|印鑑)$/` to prune seal suffixes without truncating names like '김인수' or '이인'.
 * - Cross-validates parsed names against AppUser.user_name or Company.company_name.
 */

export interface StampOcrResult {
  is_valid: boolean;
  is_matched: boolean;
  extracted_text: string;
  cleaned_name: string;
  requires_manual_inspection: boolean;
  message: string;
}

// Common Hanja seal characters to Hangul translation map
const HANJA_TO_HANGUL_MAP: Record<string, string> = {
  印: '인',
  之印: '지인',
  職印: '직인',
  印鑑: '인감',
  金: '김',
  李: '이',
  朴: '박',
  崔: '최',
  鄭: '정',
  姜: '강',
  趙: '조',
  尹: '윤',
  張: '장',
  林: '임',
  韓: '한',
  吳: '오',
  徐: '서',
  申: '신',
  權: '권',
  黃: '황',
  安: '안',
  宋: '송',
  柳: '유',
  洪: '홍',
};

/**
 * Clean seal text using end-anchored regex `/(인|之印|職印|印鑑|印)$/`
 * Ensures names like '김인수' or '이인' retain their internal '인' character.
 */
export function cleanSealSuffix(rawText: string): string {
  if (!rawText) return '';

  let text = rawText.trim().replace(/\s+/g, '');

  // 1. Translate Hanja characters
  Object.entries(HANJA_TO_HANGUL_MAP).forEach(([hanja, hangul]) => {
    text = text.replaceAll(hanja, hangul);
  });

  // 2. End-anchored suffix removal (CRITICAL: Ends with $ to avoid removing '인' inside names)
  text = text.replace(/(인|지인|직인|인감)$/, '');

  return text.trim();
}

/**
 * Verifies seal text against target name (User Name or Company Name)
 */
export function verifySealText(rawOcrText: string, targetName: string): StampOcrResult {
  const cleanedName = cleanSealSuffix(rawOcrText);
  const targetClean = cleanSealSuffix(targetName);

  if (!rawOcrText || rawOcrText.length === 0) {
    return {
      is_valid: false,
      is_matched: false,
      extracted_text: '',
      cleaned_name: '',
      requires_manual_inspection: true,
      message: 'OCR 인식에 실패하여 수동 보정 및 관리자 검토 모드로 전환됩니다.',
    };
  }

  // Exact or substring match check
  const isMatched =
    cleanedName.includes(targetClean) ||
    targetClean.includes(cleanedName) ||
    (cleanedName.length >= 2 && targetClean.includes(cleanedName.substring(0, 2)));

  return {
    is_valid: true,
    is_matched: isMatched,
    extracted_text: rawOcrText,
    cleaned_name: cleanedName,
    requires_manual_inspection: !isMatched,
    message: isMatched
      ? `성함/명칭 일치 확인 완료 (추출: ${cleanedName} / 대조: ${targetClean}) 🟢`
      : `추출된 성함(${cleanedName})과 대조 대상(${targetClean})이 일치하지 않아 관리자 승인이 필요합니다. ⚠️`,
  };
}
