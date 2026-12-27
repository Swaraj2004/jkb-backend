import jwt, { type SignOptions } from 'jsonwebtoken';
import { ALGORITHM, SECRET_KEY } from './consts';
import { TokenPayload } from './jwt_payload';

/**
 * Generates an access token with expiration.
 * @param data - TokenPayload data.
 * @param expiresIn - Expiry time (default: 30 minutes).
 * @returns JWT token as a string.
 */
export const createAccessToken = (
  data: TokenPayload,
  expiresIn: NonNullable<SignOptions['expiresIn']> = '30m'
): string => {
  if (!SECRET_KEY) {
    throw new Error('SECRET_KEY environment variable is required');
  }
  return jwt.sign(data, SECRET_KEY, {
    algorithm: ALGORITHM,
    expiresIn,
  });
};

/**
 * Verifies a JWT token and returns the decoded payload.
 * @param token - JWT token string.
 * @throws Error if verification fails.
 * @returns Decoded token payload.
 */
export const verifyToken = (token: string): TokenPayload => {
  try {
    if (!SECRET_KEY) {
      throw new Error('SECRET_KEY environment variable is required');
    }
    return jwt.verify(token, SECRET_KEY, {
      algorithms: [ALGORITHM],
    }) as TokenPayload;
  } catch (error) {
    throw new Error('Invalid token');
  }
};
