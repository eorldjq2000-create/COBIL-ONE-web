import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  listFactors: vi.fn(), enroll: vi.fn(), challenge: vi.fn(), verify: vi.fn(),
  getAuthenticatorAssuranceLevel: vi.fn(), unenroll: vi.fn(), signOut: vi.fn(),
}));
vi.mock('@/lib/v2/supabase', () => ({ getSupabaseClient: () => ({ auth: { mfa: mocks, signOut: mocks.signOut } }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
import { MfaVerification } from '../MfaVerification';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listFactors.mockResolvedValue({ data: { totp: [{ id: 'factor-1', status: 'verified' }] }, error: null });
  mocks.challenge.mockResolvedValue({ data: { id: 'challenge-1' }, error: null });
  mocks.verify.mockResolvedValue({ data: {}, error: null });
  mocks.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: 'aal2' }, error: null });
  mocks.enroll.mockResolvedValue({ data: { id: 'new-factor', totp: { uri: 'otpauth://totp/local?secret=LOCALTEST' } }, error: null });
});
afterEach(cleanup);

describe('Supabase TOTP 등록·승급', () => {
  it('challenge와 verify 뒤 실제 aal2 확인이 끝나야 성공한다', async () => {
    const onVerified = vi.fn(async () => {});
    render(<MfaVerification onVerified={onVerified} />);
    fireEvent.change(await screen.findByLabelText('auth.mfa.code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
    expect(mocks.challenge).toHaveBeenCalledWith({ factorId: 'factor-1' });
    expect(mocks.verify).toHaveBeenCalledWith({ factorId: 'factor-1', challengeId: 'challenge-1', code: '123456' });
  });
  it('verify 응답이 성공이어도 aal1이면 성공 처리하지 않는다', async () => {
    mocks.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: 'aal1' }, error: null });
    const onVerified = vi.fn(async () => {});
    render(<MfaVerification onVerified={onVerified} />);
    fireEvent.change(await screen.findByLabelText('auth.mfa.code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull());
    expect(onVerified).not.toHaveBeenCalled();
  });
  it('숫자가 아닌 코드로 SDK를 호출하지 않는다', async () => {
    render(<MfaVerification onVerified={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('auth.mfa.code'), { target: { value: 'ABCDEF' } });
    fireEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    expect(mocks.challenge).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeNull();
  });
  it('등록은 사용자 조작으로만 시작하며 QR을 표시한다', async () => {
    mocks.listFactors.mockResolvedValue({ data: { totp: [] }, error: null });
    render(<MfaVerification onVerified={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'auth.mfa.setup' }));
    await waitFor(() => expect(screen.queryByRole('img', { name: 'auth.mfa.qrLabel' })).not.toBeNull());
    expect(mocks.enroll).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('auth.mfa.code')).not.toBeNull();
  });
});
