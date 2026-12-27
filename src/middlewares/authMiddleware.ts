import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt_token';
import { TokenPayload } from '../utils/jwt_payload';
import { errorJson } from '../utils/common_funcs';
import { ERROR_CODES, STATUS_CODES, SUPER_ADMIN_ROLE } from '../utils/consts';

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

export const authMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.header('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res
      .status(STATUS_CODES.UNAUTHORIZED)
      .json(
        errorJson(
          'Authorization header is missing or invalid. Expected Bearer token',
          ERROR_CODES.AUTH_HEADER_MISSING
        )
      );
    return;
  }

  // at this point we have the proper token
  const token = authHeader.split(' ')[1];

  try {
    const user: TokenPayload = verifyToken(token);
    req.user = user;
    next();
  } catch (error) {
    res
      .status(STATUS_CODES.UNAUTHORIZED)
      .json(
        errorJson(
          'Unauthorized: Invalid or expired token',
          ERROR_CODES.INVALID_TOKEN
        )
      );
  }
};

export function authorizeRoles(allowedRoles: string[] = []) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res
        .status(STATUS_CODES.UNAUTHORIZED)
        .json(errorJson('Unauthorized', ERROR_CODES.UNAUTHORIZED));
      return;
    }

    // Full authority SUPER_ADMIN_ROLE get access to everything
    if (
      req.user.role_name === SUPER_ADMIN_ROLE ||
      allowedRoles.includes(req.user.role_name)
    ) {
      return next();
    }

    res
      .status(STATUS_CODES.FORBIDDEN_REQUEST)
      .json(errorJson('Forbidden: Access denied', ERROR_CODES.FORBIDDEN));
  };
}
