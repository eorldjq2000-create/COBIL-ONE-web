import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { changePassword, setAuthProviderForTest, type AuthProvider } from '../auth';

describe('changePassword', () => {
  let restore: () => void;
  const mockUpdateUser = vi.fn();

  beforeEach(() => {
    mockUpdateUser.mockReset();
    const fake = {
      getSession: vi.fn(),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
      updateUser: mockUpdateUser,
    } as unknown as AuthProvider;
    restore = setAuthProviderForTest(fake);
  });

  afterEach(() => {
    restore();
  });

  it('updateUser를 { password, current_password }로 정확히 1회 호출한다', async () => {
    mockUpdateUser.mockResolvedValue({ data: { user: {} }, error: null });
    await changePassword('OldPassword123!', 'NewPassword456!');
    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
    expect(mockUpdateUser).toHaveBeenCalledWith({
      password: 'NewPassword456!',
      current_password: 'OldPassword123!',
    });
  });

  it('provider.updateUser가 error를 반환하면 그대로 throw한다', async () => {
    const authError = { message: 'Invalid password', code: 'weak_password' };
    mockUpdateUser.mockResolvedValue({ data: { user: null }, error: authError });
    await expect(changePassword('OldPassword123!', 'bad')).rejects.toEqual(authError);
    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
  });
});
