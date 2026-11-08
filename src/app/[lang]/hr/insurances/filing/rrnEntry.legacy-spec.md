# 신고 파일 서버 연결 후 복원 — 닫을 때 주민번호 상태 비우기 필수

K5b에서 `RrnEntryDialog`를 서버 연결 전까지 "준비 중" 안내(`HrPending`)로 변경함에 따라 이전 단언 원문을 보존합니다.
신고 파일 서버 연결 완료 시 아래 테스트 단언을 다시 복원합니다. 닫을 때 주민번호 상태 비우기 필수.

```typescript
  it('resets values state to {} on close in RrnEntryDialog.tsx', () => {
    const dialogContent = fs.readFileSync(path.join(dir, 'RrnEntryDialog.tsx'), 'utf8');
    expect(dialogContent).toMatch(/setValues\(\s*\{\}\s*\)/);
  });
```
