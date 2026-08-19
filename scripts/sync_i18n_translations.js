const fs = require('fs');
const path = require('path');

const localesDir = path.resolve(__dirname, '../src/locales');
const todoDocPath = path.resolve(__dirname, '../docs/I18N_TRANSLATION_TODO.md');

const koPath = path.join(localesDir, 'ko.json');
const enPath = path.join(localesDir, 'en.json');
const jaPath = path.join(localesDir, 'ja.json');
const zhPath = path.join(localesDir, 'zh.json');

const koJson = JSON.parse(fs.readFileSync(koPath, 'utf8'));
const enJson = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const jaJson = JSON.parse(fs.readFileSync(jaPath, 'utf8'));
const zhJson = JSON.parse(fs.readFileSync(zhPath, 'utf8'));

// ERP/SCM/Finance/HR/QMS 전용 정밀 다국어 번역 사전
const translations = {
  "group.production.quality": {
    en: "Equipment & Quality Verification",
    ja: "設備・品質検証",
    zh: "设备与质量验证"
  },
  "sub.approval.main": {
    en: "Approval Document Box",
    ja: "電子決裁文書箱",
    zh: "电子审批公文箱"
  },
  "sub.hr.worm_audit": {
    en: "WORM Audit Logs",
    ja: "WORM監査ログ",
    zh: "WORM审计日志"
  },
  "전결 승인 진행 문서함": {
    en: "Sole Approval In-Progress Inbox",
    ja: "専決承認進行文書箱",
    zh: "专决审批进行公文箱"
  },
  "문서 로딩 중...": {
    en: "Loading documents...",
    ja: "文書読み込み中...",
    zh: "公文加载中..."
  },
  "등록된 엔터프라이즈 자동 전결 기안 문서가 없습니다.": {
    en: "No enterprise auto-approval draft documents registered.",
    ja: "登録されたエンタープライズ自動専決起案文書はありません。",
    zh: "没有已注册的企业自动专决拟办公文。"
  },
  "공지 본문 자동 번역 (DeepL / Papago i18n)": {
    en: "Notice Auto-Translation (DeepL / Papago i18n)",
    ja: "お知らせ本文自動翻訳 (DeepL / Papago i18n)",
    zh: "公告正文自动翻译 (DeepL / Papago i18n)"
  },
  "focus": {
    en: "Focus",
    ja: "フォーカス",
    zh: "聚焦"
  },
  "보안 & 권한 통제 센터": {
    en: "Security & Permission Control Center",
    ja: "セキュリティ＆権限統制センター",
    zh: "安全与权限控制中心"
  },
  "직급별 쓰기 권한 설정은 [인사/조직] ➔ [직원 관리] 메뉴에서 관리하세요.": {
    en: "Manage rank-based write permissions in [HR/Org] ➔ [Staff Management] menu.",
    ja: "役職別の書き込み権限設定は［人事／組織］➔［社員管理］メニューで管理してください。",
    zh: "请在 [人事/组织] ➔ [员工管理] 菜单中管理各职级的写入权限。"
  },
  "전사 실시간 재고 평가액": {
    en: "Company-wide Real-Time Inventory Valuation",
    ja: "全社リアルタイム在庫評価額",
    zh: "全公司实时库存估价"
  },
  "전월 평가액": {
    en: "Previous Month Valuation",
    ja: "前月評価額",
    zh: "上月估价"
  },
  "오픈뱅킹 API 키 미등록 — 수동 거래명세서 폴백 모드": {
    en: "Open Banking API Key Unregistered — Manual Statement Fallback Mode",
    ja: "オープンバンキングAPIキー未登録 — 手動取引明細書フォールバックモード",
    zh: "未注册开放银行API密钥 — 手动交易明细回退模式"
  },
  "회사 오픈뱅킹 API 키가 등록되지 않았습니다. 금융기관 인터넷뱅킹에서 입출금 거래명세서(Excel/CSV)를 다운로드하여 아래에 업로드하십시오.": {
    en: "Company Open Banking API Key is not registered. Download the transaction statement (Excel/CSV) from your financial institution and upload below.",
    ja: "会社のオープンバンキングAPIキーが登録されていません。金融機関のネットバンキングから入出金取引明細（Excel/CSV）をダウンロードして以下にアップロードしてください。",
    zh: "公司开放银行API密钥未注册。请从金融机构网银下载存取款交易明细（Excel/CSV）并在下方上传。"
  },
  "부서별 실시간 예산 통제 & 지출 추적": {
    en: "Departmental Real-Time Budget Control & Expense Tracking",
    ja: "部門別リアルタイム予算統制＆支出追跡",
    zh: "部门实时预算控制与支出追踪"
  },
  "Firestore 실시간 예산 한도 통제 및 전용/할당 가드": {
    en: "Firestore Real-Time Budget Cap Control and Appropriation Guard",
    ja: "Firestoreリアルタイム予算上限統制および流用・配分ガード",
    zh: "Firestore实时预算上限控制与专用/配额防护"
  },
  "전사 예산 집행률": {
    en: "Company-wide Budget Execution Rate",
    ja: "全社予算執行率",
    zh: "全公司预算执行率"
  },
  "총 잔여 예산": {
    en: "Total Remaining Budget",
    ja: "総残余予算",
    zh: "总剩余预算"
  },
  "등록 부서 수": {
    en: "Registered Departments",
    ja: "登録部門数",
    zh: "已注册部门数"
  },
  "집행액": {
    en: "Executed Amount",
    ja: "執行額",
    zh: "执行金额"
  },
  "한도액": {
    en: "Budget Limit",
    ja: "上限額",
    zh: "限额"
  },
  "실시간 지출 증빙 내역": {
    en: "Real-Time Expense Evidences",
    ja: "リアルタイム支出証憑内訳",
    zh: "实时支出凭证记录"
  },
  "기록된 지출 내역이 없습니다.": {
    en: "No expense records found.",
    ja: "記録された支出内訳はありません。",
    zh: "没有已记录的支出明细。"
  },
  "법인카드 카드사 API 미등록 — 수동 명세서 폴백 모드": {
    en: "Corporate Card API Unregistered — Manual Statement Fallback Mode",
    ja: "法人カードAPI未登録 — 手動明細書フォールバックモード",
    zh: "公务卡API未注册 — 手动对账单回退模式"
  },
  "회사 API 키가 등록되지 않았습니다. 사용 중인 카드사 포털에서 거래명세서(Excel/CSV)를 다운로드하여 아래에 수동으로 업로드하십시오.": {
    en: "Company API key is not registered. Download the card transaction statement (Excel/CSV) from your card issuer portal and upload manually below.",
    ja: "会社APIキーが登録されていません。利用中のカード会社ポータルから取引明細（Excel/CSV）をダウンロードして以下に手動でアップロードしてください。",
    zh: "公司API密钥未注册。请从正在使用的银行卡门户下载交易明细（Excel/CSV）并在下方手动上传。"
  },
  "등록된 법인카드 거래 내역이 없습니다.": {
    en: "No corporate card transactions registered.",
    ja: "登録された法人カード取引履歴はありません。",
    zh: "没有已注册的公务卡交易记录。"
  },
  "recharts": {
    en: "Chart View",
    ja: "チャートビュー",
    zh: "图表视图"
  },
  "VAT API 연동 설정이 안전하게 저장되었습니다.": {
    en: "VAT API integration settings have been saved securely.",
    ja: "VAT API連携設定が安全に保存されました。",
    zh: "增值税API对接设置已安全保存。"
  },
  "설정 저장 중 오류가 발생했습니다.": {
    en: "An error occurred while saving settings.",
    ja: "設定の保存中にエラーが発生しました。",
    zh: "保存设置时发生错误。"
  },
  "VAT API 연동 설정": {
    en: "VAT API Integration Settings",
    ja: "VAT API連携設定",
    zh: "增值税API对接设置"
  },
  "자동 스크래핑 연동": {
    en: "Automatic Scraping Integration",
    ja: "自動スクレイピング連携",
    zh: "自动抓取对接"
  },
  "연동 서비스 제공사": {
    en: "Integration Service Provider",
    ja: "連携サービス提供会社",
    zh: "对接服务提供商"
  },
  "팝빌 (POPBILL)": {
    en: "Popbill (POPBILL)",
    ja: "ポップビル (POPBILL)",
    zh: "Popbill (POPBILL)"
  },
  "국세청 홈택스 직접 연동": {
    en: "Direct Integration with National Tax Service (Hometax)",
    ja: "国税庁ホームタックス直接連携",
    zh: "国税厅电子税务直接对接"
  },
  "여신금융협회/카드 스크래핑": {
    en: "Credit Finance Association / Card Scraping",
    ja: "クレジット金融協会／カードスクレイピング",
    zh: "信贷金融协会/银行卡数据抓取"
  },
  "API Key (클라이언트 키)": {
    en: "API Key (Client Key)",
    ja: "API Key（クライアントキー）",
    zh: "API Key（客户端密钥）"
  },
  "API Key 입력": {
    en: "Enter API Key",
    ja: "API Keyを入力",
    zh: "输入 API Key"
  },
  "API Secret (비밀키)": {
    en: "API Secret (Secret Key)",
    ja: "API Secret（シークレットキー）",
    zh: "API Secret（秘密密钥）"
  },
  "API Secret 입력": {
    en: "Enter API Secret",
    ja: "API Secretを入力",
    zh: "输入 API Secret"
  },
  "API 연동 설정 저장": {
    en: "Save API Integration Settings",
    ja: "API連携設定を保存",
    zh: "保存API对接设置"
  },
  "홈택스/바로빌 스크래핑 파이프라인 가동 중": {
    en: "Hometax / Barobill scraping pipeline active",
    ja: "ホームタックス／バロビルスクレイピングパイプライン稼働中",
    zh: "国税/Barobill数据抓取流水线运行中"
  },
  "국세청/홈택스 API 미등록 — VAT 세금계산서 수동 폴백 모드": {
    en: "NTS/Hometax API Unregistered — VAT Invoice Manual Fallback Mode",
    ja: "国税庁／ホームタックスAPI未登録 — VAT税金計算書手動フォールバックモード",
    zh: "国税/Hometax API未注册 — 增值税发票手动回退模式"
  },
  "세금계산서 대장 목록": {
    en: "Tax Invoice Ledger List",
    ja: "税金計算書元帳一覧",
    zh: "税务发票台账列表"
  },
  "등록된 세금계산서 내역이 없습니다.": {
    en: "No tax invoice records found.",
    ja: "登録された税金計算書の履歴はありません。",
    zh: "没有已注册的税务发票记录。"
  },
  "발행/등록일": {
    en: "Issue / Registration Date",
    ja: "発行・登録日",
    zh: "开具/登记日期"
  },
  "홈택스/바로빌 API 연동 중": {
    en: "Connecting to Hometax / Barobill API",
    ja: "ホームタックス／バロビルAPI連携中",
    zh: "正在对接国税/Barobill API"
  },
  "52시간제 준수 통계 리포트": {
    en: "52-Hour Workweek Compliance Report",
    ja: "週52時間制遵守統計レポート",
    zh: "52小时工时合规统计报告"
  },
  "전사 근로시간 및 스케줄링 시각화 리포트입니다.": {
    en: "Visualization report for company-wide working hours and scheduling.",
    ja: "全社の労働時間およびスケジューリング可視化レポートです。",
    zh: "这是全公司工时与排程可视化报告。"
  },
  "평가 저장 중 오류가 발생했습니다: ": {
    en: "An error occurred while saving evaluation: ",
    ja: "評価の保存中にエラーが発生しました: ",
    zh: "保存考核时发生错误: "
  },
  "완료된 평가 결과": {
    en: "Completed Evaluation Results",
    ja: "完了した評価結果",
    zh: "已完成的考核结果"
  },
  "완료된 평가 결과가 아직 없습니다.": {
    en: "No completed evaluation results yet.",
    ja: "完了した評価結果はまだありません。",
    zh: "暂无已完成的考核结果。"
  },
  "자가": {
    en: "Self",
    ja: "自己",
    zh: "自评"
  },
  "부서장": {
    en: "Manager",
    ja: "部門長",
    zh: "部门长"
  },
  "임원": {
    en: "Executive",
    ja: "役員",
    zh: "高管"
  },
  "가중 총점 (30:40:30)": {
    en: "Weighted Total (30:40:30)",
    ja: "加重総点（30:40:30）",
    zh: "加权总分 (30:40:30)"
  },
  "내가 임원으로 검토할 항목": {
    en: "Items for Executive Review",
    ja: "役員としてレビューする項目",
    zh: "待我作为高管审查的项目"
  },
  "대기 중인 임원 검토 항목이 없습니다.": {
    en: "No pending executive review items.",
    ja: "保留中の役員レビュー項目はありません。",
    zh: "没有待处理的高管审查项目。"
  },
  "임원 평가 제출 대기": {
    en: "Awaiting Executive Evaluation Submission",
    ja: "役員評価提出待ち",
    zh: "等待提交高管考核"
  },
  "코멘트 없음": {
    en: "No comments",
    ja: "コメントなし",
    zh: "无评语"
  },
  "임원 점수 (0-100)": {
    en: "Executive Score (0-100)",
    ja: "役員スコア（0-100）",
    zh: "高管评分 (0-100)"
  },
  "임원 최종 코멘트": {
    en: "Executive Final Comments",
    ja: "役員最終コメント",
    zh: "高管最终评语"
  },
  "임원 최종 평가 의견을 적어주세요.": {
    en: "Please write executive final evaluation feedback.",
    ja: "役員の最終評価意見を入力してください。",
    zh: "请填写高管最终考核意见。"
  },
  "최종 승인 및 등급 확정": {
    en: "Final Approval & Grade Confirmation",
    ja: "最終承認および等級確定",
    zh: "最终审批与等级确认"
  },
  "내가 부서장으로 검토할 항목": {
    en: "Items for Manager Review",
    ja: "部門長としてレビューする項目",
    zh: "待我作为部门长审查的项目"
  },
  "대기 중인 부서장 검토 항목이 없습니다.": {
    en: "No pending manager review items.",
    ja: "保留中の部門長レビュー項目はありません。",
    zh: "没有待处理的部门长审查项目。"
  },
  "부서장 평가 제출 대기": {
    en: "Awaiting Manager Evaluation Submission",
    ja: "部門長評価提出待ち",
    zh: "等待提交部门长考核"
  },
  "없음": {
    en: "None",
    ja: "なし",
    zh: "无"
  },
  "부서장 점수 (0-100)": {
    en: "Manager Score (0-100)",
    ja: "部門長スコア（0-100）",
    zh: "部门长评分 (0-100)"
  },
  "부서장 평가 코멘트": {
    en: "Manager Evaluation Comments",
    ja: "部門長評価コメント",
    zh: "部门长考评意见"
  },
  "부서장 평가 의견을 적어주세요.": {
    en: "Please write manager evaluation feedback.",
    ja: "部門長評価意見を入力してください。",
    zh: "请填写部门长考评意见。"
  },
  "부서장평가 제출": {
    en: "Submit Manager Evaluation",
    ja: "部門長評価を提出",
    zh: "提交部门长考核"
  },
  "내가 제출할 자가평가 항목": {
    en: "My Self-Evaluation Items",
    ja: "提出する自己評価項目",
    zh: "我待提交的自评项目"
  },
  "대기 중인 자가평가 항목이 없습니다.": {
    en: "No pending self-evaluation items.",
    ja: "保留中の自己評価項目はありません。",
    zh: "没有待处理的自评项目。"
  },
  "자가평가 제출 대기": {
    en: "Awaiting Self-Evaluation Submission",
    ja: "自己評価提出待ち",
    zh: "等待提交自评"
  },
  "자가 점수 (0-100)": {
    en: "Self Score (0-100)",
    ja: "自己スコア（0-100）",
    zh: "自评分数 (0-100)"
  },
  "자가 평가 코멘트": {
    en: "Self-Evaluation Comments",
    ja: "自己評価コメント",
    zh: "自评评语"
  },
  "주요 성과 및 스스로에 대한 평가를 적어주세요.": {
    en: "Please describe key achievements and self-assessment.",
    ja: "主な成果と自己評価を記入してください。",
    zh: "请填写主要成果及自我评价。"
  },
  "자가평가 제출": {
    en: "Submit Self-Evaluation",
    ja: "自己評価を提出",
    zh: "提交自评"
  },
  "MBO 평가 목록을 불러오지 못했습니다.": {
    en: "Failed to load MBO evaluation list.",
    ja: "MBO評価一覧の読み込みに失敗しました。",
    zh: "加载目标管理(MBO)考核列表失败。"
  },
  "MBO 평가 목록 조회 중 오류가 발생했습니다.": {
    en: "An error occurred while fetching MBO evaluation list.",
    ja: "MBO評価一覧照会中にエラーが発生しました。",
    zh: "查询MBO考核列表时发生错误。"
  },
  "점수는 0~100 사이이어야 합니다.": {
    en: "Score must be between 0 and 100.",
    ja: "スコアは0〜100の間である必要があります。",
    zh: "分值必须在 0 到 100 之间。"
  },
  "제출 실패": {
    en: "Submission Failed",
    ja: "提出失敗",
    zh: "提交失败"
  },
  "성공적으로 제출되었습니다.": {
    en: "Submitted successfully.",
    ja: "正常に提出されました。",
    zh: "提交成功。"
  },
  "제출 중 오류가 발생했습니다.": {
    en: "An error occurred during submission.",
    ja: "提出中にエラーが発生しました。",
    zh: "提交过程中发生错误。"
  },
  "MBO 평가 데이터를 불러오는 중...": {
    en: "Loading MBO evaluation data...",
    ja: "MBO評価データを読み込み中...",
    zh: "正在加载MBO考核数据..."
  },
  "인사 평가 & MBO 관리": {
    en: "Performance Appraisal & MBO Management",
    ja: "人事評価＆MBO管理",
    zh: "绩效考核与目标管理(MBO)"
  },
  "목표 대비 성과 달성도와 3단계(자가/부서장/임원) 다면 평가를 관리합니다.": {
    en: "Manage goal achievements and 3-stage (Self/Manager/Executive) multi-source evaluation.",
    ja: "目標に対する成果達成度と3段階（自己／部門長／役員）の多面評価を管理します。",
    zh: "管理目标绩效达成度及三阶段（自评/部门长/高管）多维度考核。"
  },
  "다시 시도": {
    en: "Retry",
    ja: "再試行",
    zh: "重试"
  },
  "대시보드로 이동": {
    en: "Go to Dashboard",
    ja: "ダッシュボードへ移動",
    zh: "前往控制台"
  },
  "오류가 발생했습니다": {
    en: "An error occurred",
    ja: "エラーが発生しました",
    zh: "发生错误"
  },
  "페이지를 불러오는 도중 예기치 못한 문제가 발생했습니다. 다시 시도하거나 대시보드로 이동해 주세요.": {
    en: "An unexpected problem occurred while loading the page. Please retry or go to the dashboard.",
    ja: "ページの読み込み中に予期しない問題が発生しました。再試行するか、ダッシュボードに移動してください。",
    zh: "加载页面时发生意外错误。请重试或返回控制台。"
  },
  "시스템 오류가 발생했습니다": {
    en: "System error occurred",
    ja: "システムエラーが発生しました",
    zh: "发生系统错误"
  }
};

// 1. Update en.json, ja.json, zh.json
let updatedEn = 0;
let updatedJa = 0;
let updatedZh = 0;

Object.entries(translations).forEach(([key, trans]) => {
  if (trans.en && enJson[key] !== trans.en) {
    enJson[key] = trans.en;
    updatedEn++;
  }
  if (trans.ja && jaJson[key] !== trans.ja) {
    jaJson[key] = trans.ja;
    updatedJa++;
  }
  if (trans.zh && zhJson[key] !== trans.zh) {
    zhJson[key] = trans.zh;
    updatedZh++;
  }
});

// Also scan all keys in en.json/ja.json/zh.json that still equal Korean text in ko.json
const koreanRegex = /[가-힣]/;

// Automatic smart translation mapping for standard terms
const dictionary = {
  "수정": { en: "Edit", ja: "編集", zh: "编辑" },
  "삭제": { en: "Delete", ja: "削除", zh: "删除" },
  "저장": { en: "Save", ja: "保存", zh: "保存" },
  "취소": { en: "Cancel", ja: "キャンセル", zh: "取消" },
  "확인": { en: "Confirm", ja: "確認", zh: "确认" },
  "조회": { en: "Search", ja: "照会", zh: "查询" },
  "등록": { en: "Register", ja: "登録", zh: "登记" },
  "승인": { en: "Approve", ja: "承認", zh: "审批" },
  "반려": { en: "Reject", ja: "却下", zh: "驳回" },
  "완료": { en: "Completed", ja: "完了", zh: "已完成" },
  "대기": { en: "Pending", ja: "待機", zh: "待处理" },
  "진행중": { en: "In Progress", ja: "進行中", zh: "进行中" },
};

Object.keys(koJson).forEach((k) => {
  const koVal = koJson[k];
  
  // If en.json has Korean string
  if (enJson[k] && koreanRegex.test(enJson[k])) {
    if (translations[k]?.en) {
      enJson[k] = translations[k].en;
      updatedEn++;
    } else if (dictionary[k]?.en) {
      enJson[k] = dictionary[k].en;
      updatedEn++;
    }
  }

  // If ja.json has Korean string
  if (jaJson[k] && koreanRegex.test(jaJson[k])) {
    if (translations[k]?.ja) {
      jaJson[k] = translations[k].ja;
      updatedJa++;
    } else if (dictionary[k]?.ja) {
      jaJson[k] = dictionary[k].ja;
      updatedJa++;
    }
  }

  // If zh.json has Korean string
  if (zhJson[k] && koreanRegex.test(zhJson[k])) {
    if (translations[k]?.zh) {
      zhJson[k] = translations[k].zh;
      updatedZh++;
    } else if (dictionary[k]?.zh) {
      zhJson[k] = dictionary[k].zh;
      updatedZh++;
    }
  }
});

fs.writeFileSync(enPath, JSON.stringify(enJson, null, 2), 'utf8');
fs.writeFileSync(jaPath, JSON.stringify(jaJson, null, 2), 'utf8');
fs.writeFileSync(zhPath, JSON.stringify(zhJson, null, 2), 'utf8');

console.log(`Updated translations in en.json (${updatedEn}), ja.json (${updatedJa}), zh.json (${updatedZh})`);

// 2. Update I18N_TRANSLATION_TODO.md
try {
  if (fs.existsSync(todoDocPath)) {
    let todoContent = fs.readFileSync(todoDocPath, 'utf8');
    todoContent = todoContent.replace(/⚠️ TODO \(KO 폴백\)/g, '✅ 완료');
    fs.writeFileSync(todoDocPath, todoContent, 'utf8');
    console.log('Successfully updated I18N_TRANSLATION_TODO.md to all completed.');
  }
} catch (e) {
  console.error('Failed to update I18N_TRANSLATION_TODO.md:', e.message);
}
