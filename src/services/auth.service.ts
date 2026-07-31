import { getAuth } from 'firebase-admin/auth';
import { adminApp } from '@/lib/firebase-admin';

export const authService = {
  /**
   * Creates a session cookie from an ID token.
   */
  async createSessionCookie(idToken: string) {
    const expiresIn = 60 * 60 * 24 * 5 * 1000; // 5 days
    try {
      const sessionCookie = await getAuth(adminApp).createSessionCookie(idToken, { expiresIn });
      return { sessionCookie, expiresIn };
    } catch (error) {
      console.error('Error creating session cookie:', error);
      throw new Error('Failed to create session cookie');
    }
  },

  /**
   * Revokes all refresh tokens for a user.
   */
  async revokeUserSessions(uid: string) {
    try {
      await getAuth(adminApp).revokeRefreshTokens(uid);
      console.log(`Tokens revoked for user: ${uid}`);
    } catch (error) {
      console.error('Error revoking tokens:', error);
      throw new Error('Failed to revoke tokens');
    }
  },

  /**
   * Verifies the session cookie and returns decoded claims.
   */
  async verifySessionCookie(sessionCookie: string) {
    try {
      const decodedClaims = await getAuth(adminApp).verifySessionCookie(sessionCookie, true);
      return decodedClaims;
    } catch (error) {
      // Intentionally not logging full error to avoid leak
      console.error('Session cookie verification failed');
      throw new Error('Unauthorized');
    }
  }
};
