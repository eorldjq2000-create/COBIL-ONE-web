# 서버 업로드 API 연결 후 복원 — 외부 처리 업체(Google Gemini·Upstage) 고지 필수

K1에서 `TradeUpload`를 서버 업로드 API 연결 전까지 "준비 중" 안내 화면(`TradePending`)으로 변경함에 따라 이전 단언 원문을 보존합니다.
서버 업로드 API 연결 완료 시 아래 테스트 단언을 다시 복원합니다. 외부 처리 업체(Google Gemini·Upstage) 고지 필수.

```typescript
  it('TradeUpload renders permissions, steps, fees, and disclaimers', () => {
    const htmlSW = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [{ id: '1', lcNumber: 'L1' }], step: 'IDLE', errorCode: null, errorMessage: null,
      estimate: null, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlSW).toContain('Google Gemini');
    expect(htmlSW).toContain('Upstage');
    expect(htmlSW).toContain('자동 분류 전');
    expect(htmlSW).toContain('상업송장');

    const htmlW = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessW, lcs: [{ id: '1', lcNumber: 'L1' }], step: 'IDLE', errorCode: null, errorMessage: null,
      estimate: null, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlW).not.toContain('상업송장');
    expect(htmlW).not.toContain('L1');

    const htmlReady = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [], step: 'READY', errorCode: null, errorMessage: null,
      estimate: { estimatedCoins: 13, freeTrialLeft: 0, pageCount: 2 }, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlReady).toContain('13코인');
    expect(htmlReady).toContain('차감됩니다');
    expect(htmlReady).toContain('읽기 시작');
    expect(htmlReady).toContain('나중에 읽기');
    expect(htmlReady).not.toContain('올리기');

    const htmlExtracting = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [], step: 'EXTRACTING', errorCode: null, errorMessage: null,
      estimate: null, busy: true, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlExtracting).not.toContain('읽기 시작');
    expect(htmlExtracting).not.toContain('올리기');
    expect(htmlExtracting).toContain('읽는 중');

    const htmlErr = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [], step: 'ERROR', errorCode: 'PDF_ENCRYPTED', errorMessage: null,
      estimate: null, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlErr).toContain('요금은 부과되지 않습니다');
  });
```
