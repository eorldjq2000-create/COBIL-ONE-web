import { Box, FileCheck, Calculator, Building2 } from 'lucide-react';
import { ManualSection } from '../manualTypes';

export const erpSections: ManualSection[] = [
  {
    id: 'production',
    icon: Box,
    color: 'text-orange-500 bg-orange-50 dark:bg-orange-900/20',
    title: 'ERP - MES 생산 & 다단계 BOM',
    items: [
      {
        title: 'BOM(자재명세서) 등록',
        desc: '\'BOM 목록\' 탭에서 \'BOM 추가\' 버튼을 클릭합니다.',
        points: [
          '제품명, 제품 코드(선택), 구성 자재(이름/수량/단위)를 입력합니다.',
          '자재는 + 버튼으로 여러 개 추가할 수 있습니다.',
        ]
      },
      {
        title: '생산지시 & 소요량 자동 역산',
        desc: 'BOM을 선택하고 생산 수량을 입력하면 소요량이 자동으로 계산됩니다.',
        points: [
          '예시: BOM에 자재 A가 5kg 필요 → 100개 생산 시 500kg 자동 계산',
          '계산 결과는 모달 내 미리보기로 확인 후 저장할 수 있습니다.',
        ]
      },
      {
        title: '생산 진행 상태 관리',
        desc: '\'생산지시 현황\' 탭에서 각 생산지시의 상태를 변경합니다.',
        points: [
          '계획(PLANNED) → 생산중(IN_PROGRESS) → 완료(COMPLETED) 순서로 진행됩니다.',
          '\'다음 단계\' 버튼을 클릭하여 상태를 업데이트합니다.',
        ]
      },
    ]
  },
  {
    id: 'approval',
    icon: FileCheck,
    color: 'text-cyan-500 bg-cyan-50 dark:bg-cyan-900/20',
    title: 'ERP - 다목적 전자결재',
    items: [
      {
        title: '결재 문서 기안',
        desc: '\'결재 기안\' 버튼을 클릭하여 새 결재 문서를 작성합니다.',
        points: [
          '문서 종류: 지출결의서, 구매품의서, 업무보고서, 휴가신청서, 기안서, 계약승인요청',
          '제목, 결재자명, 금액(선택), 내용을 입력하고 제출합니다.',
        ]
      },
      {
        title: '결재 처리',
        desc: '\'결재 대기함\' 탭에서 자신이 결재자인 문서를 처리합니다.',
        points: [
          '의견을 입력한 후 \'승인\' 또는 \'반려\' 버튼을 클릭합니다.',
          '처리 결과는 기안자의 \'내 결재 문서\' 탭에 바로 반영됩니다.',
        ]
      },
      {
        title: '결재 이력 확인',
        desc: '각 문서 상세 화면 하단에 결재 이력이 시간순으로 표시됩니다.',
        points: [
          '승인/반려 날짜, 결재자명, 의견이 모두 기록됩니다.',
          '결재 이력은 수정되지 않으며 영구적으로 보관됩니다.',
        ]
      },
    ]
  },
  {
    id: 'finance',
    icon: Calculator,
    color: 'text-green-600 bg-green-50 dark:bg-green-900/20',
    title: 'ERP - 스마트 회계 & 자금',
    items: [
      {
        title: '일반전표 입력',
        desc: '\'일반전표 관리\'에서 거래일자, 적요, 차변/대변 계정과목과 금액을 입력합니다.',
        points: [
          '대차평균(차변 합계 = 대변 합계)이 맞아야 저장됩니다.',
          '계정 코드를 선택하면 계정명이 자동으로 입력됩니다.',
        ]
      },
      {
        title: '계정과목 초기화',
        desc: '최초 접속 시 기본 계정과목이 자동으로 세팅됩니다.',
        points: [
          '안내 메시지: 이것은 기본 계정과목 세팅값입니다. 회사 실정에 맞게 수정 및 추가하여 사용해주십시오.',
          '이후에는 등록된 계정과목 목록에서 선택하여 전표를 작성합니다.',
        ]
      },
    ]
  },
  {
    id: 'account',
    icon: Building2,
    color: 'text-gray-500 bg-gray-100 dark:bg-neutral-800',
    title: '계정 & 설정',
    items: [
      {
        title: '직원 초대',
        desc: '대시보드 또는 \'직원 관리\'에서 초대 코드를 확인하고 직원에게 공유합니다.',
        points: [
          '직원은 회원가입 시 초대 코드를 입력하면 자동으로 연결됩니다.',
          '초대 코드는 보안을 위해 재발급이 가능합니다.',
        ]
      },
      {
        title: '플랜 업그레이드',
        desc: '사이드바 \'구독 및 결제\' 메뉴에서 원하는 플랜을 선택합니다.',
        points: [
          '모듈별 개별 구독도 가능합니다.',
          '업그레이드 후 즉시 해당 기능이 활성화됩니다.',
        ]
      },
      {
        title: '비밀번호 변경',
        desc: '\'설정\' 메뉴에서 비밀번호를 변경하거나, 로그인 화면의 \'비밀번호 찾기\'를 이용합니다.',
        points: [
          '이메일 인증을 통해 안전하게 재설정됩니다.',
        ]
      },
    ]
  },
];
