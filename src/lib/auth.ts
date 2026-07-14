import jwt from 'jsonwebtoken';
import { NextRequest } from 'next/server';

const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret-key';

export interface AuthPayload {
  user_id: string;
  email: string;
  name: string;
  role: '학생' | '학부모' | '강사' | '원장';
}

/**
 * Generate a JWT token containing the user details
 */
export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

/**
 * Verify a JWT token and return the payload
 */
export function verifyToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthPayload;
  } catch (error) {
    return null;
  }
}

/**
 * Extract and verify user details from a NextRequest cookie
 */
export function getUserFromRequest(request: NextRequest): AuthPayload | null {
  const token = request.cookies.get('token')?.value;
  if (!token) return null;
  return verifyToken(token);
}
