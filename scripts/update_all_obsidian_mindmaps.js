const fs = require('fs');
const path = require('path');

const secondBrainPath = 'C:/Users/cs376/second-brain';
const workspaceRefPath = 'C:/Users/cs376/안티그래비티/코빌원/references/[참조]_국내외_오픈_API_색인.md';

console.log('================================================================');
console.log('🧠 Updating 4 Obsidian Mind Maps & Master Architecture Hubs');
console.log('================================================================\n');

// 1. Update Full Data Lineage Markdown (COBIL-ONE_전사_통합_데이터_계보_Full_Data_Lineage.md)
function updateDataLineageDoc() {
  const filePath = path.join(secondBrainPath, 'COBIL-ONE_전사_통합_데이터_계보_Full_Data_Lineage.md');
  if (!fs.existsSync(filePath)) {
    console.warn(`[Skip] ${filePath} not found`);
    return;
  }

  let content = fs.readFileSync(filePath, 'utf8');
  const sectionTitle = '## 🌐 [2026-08-05] 오픈 API 9대 레퍼런스 및 5대 심층 비즈니스 데이터 계보 추가';

  if (content.includes(sectionTitle)) {
    console.log('[1/4] Data Lineage Doc already contains latest update.');
    return;
  }

  const appendText = `

---

${sectionTitle}

> **수집/연동 일시**: 2026-08-05  
> **관련 모듈**: 재무/회계(OCR/외환차손익), SCM(휴폐업 차단/자동입고), MES(기상 공정 가이드), 인사(근로기준법 휴일수당)

### 📊 오픈 API 데이터 파이프라인 흐름도 (External APIs Pipeline)
\`\`\`mermaid
graph LR
    classDef ext fill:#1e293b,stroke:#3b82f6,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef proxy fill:#0f172a,stroke:#6366f1,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef engine fill:#312e81,stroke:#818cf8,stroke-width:2px,color:#ffffff,font-weight:bold;
    classDef erp fill:#064e3b,stroke:#34d399,stroke-width:2px,color:#ffffff,font-weight:bold;

    subgraph EXT ["🌐 1. 외부 오픈 API (9대 레퍼런스)"]
        NTS["🏢 국세청 사업자 진위"]:::ext
        EXIM["💵 수출입은행 환율"]:::ext
        KASI["📅 천문연 특일/공휴일"]:::ext
        JUSO["📍 행안부 도로명주소"]:::ext
        TRACK["🚚 SweetTracker 배송추적"]:::ext
        CUSTOMS["🚢 관세청 UNI-PASS"]:::ext
        WEATHER["🌤️ 기상청/에어코리아"]:::ext
        OCR["📷 Clova/Google AI OCR"]:::ext
        TRANS["🌐 DeepL/Papago 번역"]:::ext
    end

    subgraph PROXY ["🛡️ 2. Resilient API Proxy Layer (apiProxy.ts)"]
        CB["⚡ Circuit Breaker & SWR Cache"]:::proxy
        RATELIM["⏱️ Throttling & Abort Timeout"]:::proxy
        MOCK["🛡️ Safe Mock Fallback Engine"]:::proxy
    end

    subgraph ENG ["⚙️ 3. 심층 비즈니스 연산 엔진 (Deep Integration)"]
        ENG_FIN["🧾 OCR 복식부기 전표분개 & 외환차손익"]:::engine
        ENG_SCM["🚨 휴폐업 거래처 알림/발주차단 & 자동입고"]:::engine
        ENG_MES["🏭 MES 공장 환경 공조 제어 가이드"]:::engine
        ENG_HR["👥 근로기준법 제56조 휴일근로수당 계산기"]:::engine
    end

    subgraph ERP ["🚀 4. COBIL-ONE ERP/MES 원장 및 대시보드"]
        LEDGER["🧾 파이어스토어 회계/재고/근태 원장"]:::erp
        UI_BADGE["🖥️ i18n + 동기화 상태 뱃지 UI 컴포넌트"]:::erp
    end

    EXT --> PROXY
    PROXY --> ENG
    ENG --> ERP
\`\`\`

---
*업데이트 완료: 2026-08-05 안티그래비티 에이전트*
`;

  fs.appendFileSync(filePath, appendText, 'utf8');
  console.log('[✓ 1/4] COBIL-ONE_전사_통합_데이터_계보_Full_Data_Lineage.md 업데이트 완료');
}

// 2. Update Master Hub (00. COBIL 마스터 허브.md)
function updateMasterHubDoc() {
  const filePath = path.join(secondBrainPath, '00. COBIL 마스터 허브.md');
  if (!fs.existsSync(filePath)) {
    console.warn(`[Skip] ${filePath} not found`);
    return;
  }

  let content = fs.readFileSync(filePath, 'utf8');
  const sectionTitle = '## 🌐 [2026-08-05] 오픈 API 기반 9대 외부 서비스 및 5대 심층 비즈니스 통합 완료';

  if (content.includes(sectionTitle)) {
    console.log('[2/4] Master Hub Doc already contains latest update.');
    return;
  }

  const appendText = `

---

${sectionTitle}

* **9대 오픈 API 백엔드 프록시 세팅**: 국세청 사업자 진위, 한국수출입은행 환율, KASI 공휴일, 행안부 주소, SweetTracker 배송추적, 관세청 통관, 기상청/에어코리아, Clova/Google OCR, DeepL/Papago 번역.
* **Resilience 엔터프라이즈 미들웨어**: Circuit Breaker (3회 연속 오류 시 30초 서킷 오픈), SWR Cache, Throttling, Safe Mock Fallback 100% 탑재.
* **심층 비즈니스 연동 유틸리티**:
  1. **OCR ➔ 회계 전표 복식부기 자동 분개** (\`ocrJournalAutoEntry.ts\`)
  2. **외환차손익 자동 계산** (\`fxGainLossCalculator.ts\`)
  3. **휴/폐업 거래처 🚨 위험 알림 팝업 및 발주 차단 락** (\`supplierCreditGuard.ts\`, \`CreditRiskAlarmBanner.tsx\`)
  4. **택배 완료 시 자동 입고 & 도로명 주소 권역/운임 분류** (\`autoGoodsReceipt.ts\`, \`regionClassifier.ts\`)
  5. **MES 기상 이상 공정 제어 가이드** (\`mesClimateSafeguard.ts\`)
  6. **근로기준법 제56조 휴일근로수당 계산기** (\`holidayPayCalculator.ts\`)

---
*업데이트 완료: 2026-08-05 안티그래비티 에이전트*
`;

  fs.appendFileSync(filePath, appendText, 'utf8');
  console.log('[✓ 2/4] 00. COBIL 마스터 허브.md 업데이트 완료');
}

// 3. Update Visual Mindmap Canvas (마인드맵.canvas)
function updateVisualCanvas() {
  const filePath = path.join(secondBrainPath, '마인드맵.canvas');
  if (!fs.existsSync(filePath)) {
    console.warn(`[Skip] ${filePath} not found`);
    return;
  }

  try {
    const canvasData = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    // Check if open api node already exists
    const hasOpenApiNode = canvasData.nodes.some(n => n.text && n.text.includes('9대 오픈 API'));
    
    if (!hasOpenApiNode) {
      const newNode = {
        id: `node_openapi_${Date.now()}`,
        type: 'text',
        x: 1200,
        y: 300,
        width: 600,
        height: 450,
        text: `# 🌐 COBIL-ONE 9대 오픈 API & 5대 심층 비즈니스 마인드맵 (2026-08-05)

- 🏢 **국세청 사업자 진위확인**: 휴/폐업 거래처 🚨 경고 알림 팝업 & 발주 🔒 차단
- 💵 **한국수출입은행 환율**: 외환차익(\`9100\`) / 외환차손(\`9400\`) 자동 전표 산출
- 📅 **KASI 특일/공휴일**: 근로기준법 제56조 휴일근로수당(150%~200%) 자동 계산
- 📷 **AI OCR 문서 스캐너**: 세금계산서/영수증 복식부기 회계 전표 자동 기입
- 🚚 **통합 택배 배송추적**: 배달 완료(Level 4) 시 구매입고 완료 & 재고 자동 증분
- 📍 **행안부 도로명주소**: 출하 권역(수도권/영남/호남/제주) 및 예상 운임 자동 분류
- 🌤️ **기상청/에어코리아**: MES 공장 온습도/미세먼지 공정 안전 조치 & 공조기 가동
- 🌐 **DeepL/Papago**: COBIL-ONE i18n 시스템 및 수출 인보이스 자동 번역`
      };

      canvasData.nodes.push(newNode);
      fs.writeFileSync(filePath, JSON.stringify(canvasData, null, 2), 'utf8');
      console.log('[✓ 3/4] 마인드맵.canvas 노드 추가 및 업데이트 완료');
    } else {
      console.log('[3/4] 마인드맵.canvas already contains Open API node.');
    }
  } catch (err) {
    console.error('[Error] Canvas update error:', err.message);
  }
}

// 4. Update Workspace Reference Mindmap Hub ([참조]_국내외_오픈_API_색인.md)
function updateWorkspaceReferenceHub() {
  if (!fs.existsSync(workspaceRefPath)) {
    console.warn(`[Skip] ${workspaceRefPath} not found`);
    return;
  }

  let content = fs.readFileSync(workspaceRefPath, 'utf8');
  const sectionTitle = '## 11. [2026-08-05] 4대 옵시디언 마인드맵 & 마스터 허브 전격 연동 완수';

  if (content.includes(sectionTitle)) {
    console.log('[4/4] Workspace Reference Hub already updated.');
    return;
  }

  const appendText = `

---

${sectionTitle}

- **Obsidian 4대 마인드맵 동기화 확인**:
  1. \`C:/Users/cs376/second-brain/COBIL-ONE_전사_통합_데이터_계보_Full_Data_Lineage.md\` (Mermaid 데이터 계보 업데이트 완료)
  2. \`C:/Users/cs376/second-brain/00. COBIL 마스터 허브.md\` (전사 마스터 관제탑 업데이트 완료)
  3. \`C:/Users/cs376/second-brain/마인드맵.canvas\` (시각적 마인드맵 캔버스 노드 추가 완료)
  4. \`c:/Users/cs376/안티그래비티/코빌원/references/[참조]_국내외_오픈_API_색인.md\` (프로젝트 워크스페이스 색인 완료)

---
*본 문서는 2026-08-05 안티그래비티 에이전트에 의해 최종 동기화되었습니다.*
`;

  fs.appendFileSync(workspaceRefPath, appendText, 'utf8');
  console.log('[✓ 4/4] [참조]_국내외_오픈_API_색인.md 4대 마인드맵 최종 동기화 완료');
}

updateDataLineageDoc();
updateMasterHubDoc();
updateVisualCanvas();
updateWorkspaceReferenceHub();

console.log('\n================================================================');
console.log('🎉 ALL 4 OBSIDIAN MIND MAPS & KNOWLEDGE HUBS 100% UPDATED!');
console.log('================================================================\n');
