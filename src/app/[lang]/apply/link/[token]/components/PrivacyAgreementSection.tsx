'use client';

import React from 'react';

interface PrivacyAgreementSectionProps {
  privacyAgreed: boolean;
  talentPoolAgreed: boolean;
  setPrivacyAgreed: (agreed: boolean) => void;
  setTalentPoolAgreed: (agreed: boolean) => void;
}

export function PrivacyAgreementSection({
  privacyAgreed,
  talentPoolAgreed,
  setPrivacyAgreed,
  setTalentPoolAgreed
}: PrivacyAgreementSectionProps) {
  return (
    <div className="bg-gray-50 dark:bg-neutral-900/50 rounded-xl p-5 border border-gray-200 dark:border-neutral-700 space-y-4 text-sm text-gray-600 dark:text-gray-400">
      <h4 className="font-bold text-gray-900 dark:text-white mb-2">개인정보 수집 및 이용 동의</h4>
      
      <div className="space-y-2 mb-4 bg-white dark:bg-neutral-800 p-4 rounded-lg border border-gray-100 dark:border-neutral-800 text-xs">
        <p><strong>1. 수집 및 이용 목적:</strong> [필수] 채용 전형 진행, 본인 확인, 전형 결과 안내 / [선택] 향후 상시 채용(인재풀) 인력 검토 및 채용 기회 제공</p>
        <p><strong>2. 수집 항목:</strong> 성명, 연락처, 이메일, 학력/경력 사항, 이력서 첨부파일, 증명사진, 추가 답변내용 등</p>
        <p><strong>3. 보유 및 파기 기간:</strong> <br/>- [필수] 채용 전형 종료(불합격 확정) 후 <strong>5일 이내 파기</strong><br/>- [선택] 인재풀 동의 시 불합격 확정일로부터 <strong>6개월(180일)간 보관 후 파기</strong></p>
        <p><strong>4. 동의 거부 권리 및 불이익:</strong> 귀하는 개인정보 수집·이용 동의를 거부할 권리가 있습니다. 단, [필수] 항목 미동의 시 채용 전형 진행이 불가능하여 지원서 제출이 제한됩니다. [선택] 항목은 미동의하더라도 채용 불이익이 전혀 없습니다.</p>
      </div>

      <label className="flex items-start gap-3 cursor-pointer">
        <input 
          type="checkbox" 
          checked={privacyAgreed}
          onChange={(e) => setPrivacyAgreed(e.target.checked)}
          className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
        />
        <span className="font-medium text-gray-900 dark:text-white">
          [필수] 개인정보 수집·이용 동의 (채용 전형 진행용)
        </span>
      </label>

      <label className="flex items-start gap-3 cursor-pointer">
        <input 
          type="checkbox" 
          checked={talentPoolAgreed}
          onChange={(e) => setTalentPoolAgreed(e.target.checked)}
          className="mt-1 w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
        />
        <span>
          [선택] 불합격 시 인재풀 등록 및 6개월 보관 동의
        </span>
      </label>
    </div>
  );
}
