export interface ParsedBankDetails {
  tag: string;
  bankDetails: string;
  isVerified: boolean;
}

/**
 * ReDoS 취약 정규식을 전면 차단하고, 외부 의존성 설치 실패(404) 시
 * 순수 JS/TS 라인 단위 파싱(Surgical Bypass)을 통해 멀티라인 Tag 57A/D를 안전하게 디코딩합니다.
 */
export function parseSwiftTag57Secure(swiftMessage: string): ParsedBankDetails {
  try {
    if (!swiftMessage) {
      return { tag: "57", bankDetails: "", isVerified: false };
    }

    const lines = swiftMessage.split(/\r?\n/);
    let isCapturing = false;
    let capturedTag = "57";
    const capturedLines: string[] = [];

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      // Tag 57A 또는 57D 시작점 감지
      if (trimmedLine.startsWith(":57A:") || trimmedLine.startsWith(":57D:")) {
        isCapturing = true;
        capturedTag = trimmedLine.substring(1, 4); // "57A" 또는 "57D"
        const content = trimmedLine.substring(5).trim();
        if (content) {
          capturedLines.push(content);
        }
        continue;
      }

      // 다른 태그 시작점 감지 시 캡처 중단 (예: :20:, :44C:, :71B: 등)
      if (isCapturing && trimmedLine.startsWith(":") && /^\:\d{2}[A-Z]*\:\s*/.test(trimmedLine)) {
        isCapturing = false;
        break;
      }

      // 캡처 중인 경우 계속 추가 (멀티라인 지원)
      if (isCapturing) {
        capturedLines.push(trimmedLine);
      }
    }

    const bankDetails = capturedLines.join("\n");
    return {
      tag: capturedTag,
      bankDetails,
      isVerified: bankDetails.length > 0
    };
  } catch (error) {
    console.error("[SWIFT Secure Parsing Failure] Fallback safe parsing error:", error);
    return { tag: "57", bankDetails: "", isVerified: false };
  }
}

/**
 * 정규식을 사용하지 않고 단일 라인 SWIFT 태그(예: 20, 31D, 44C, 48, 71B) 값을 추출합니다.
 */
export function parseSwiftTagsSecure(swiftMessage: string, tags: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const tag of tags) {
    result[tag] = "N/A";
  }
  
  if (!swiftMessage) return result;

  const lines = swiftMessage.split(/\r?\n/);
  for (const line of lines) {
    const trimmedLine = line.trim();
    for (const tag of tags) {
      const tagPrefix = `:${tag}:`;
      if (trimmedLine.startsWith(tagPrefix)) {
        const content = trimmedLine.substring(tagPrefix.length).trim();
        result[tag] = content || "N/A";
      }
    }
  }
  
  return result;
}
