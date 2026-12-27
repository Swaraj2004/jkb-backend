import { compare } from 'bcrypt';
import { format, toZonedTime } from 'date-fns-tz';
import { Request, Response } from 'express';
import { errorJson } from '../utils/common_funcs';
import {
  ACCESS_TOKEN_EXPIRE_MINUTES,
  ERROR_CODES,
  LOGGING_INFO,
  STATUS_CODES,
  TZ_INDIA,
} from '../utils/consts';
import { prismaClient } from '../utils/database';
import { TokenPayload } from '../utils/jwt_payload';
import { createAccessToken } from '../utils/jwt_token';
import { logAuthEvent } from '../logging/logger_helper';

export async function login(req: Request, res: Response): Promise<void> {
  try {
    const { email, password } = req.body;

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'Email and password are required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }

    const userRecord = await prismaClient.user.findUnique({
      where: { email: email },
    });

    if (!userRecord) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(errorJson('User not found', ERROR_CODES.USER_NOT_FOUND));
      return;
    }

    const passwordMatch = await compare(password, userRecord.password);
    if (!passwordMatch) {
      res
        .status(STATUS_CODES.UNAUTHORIZED)
        .json(errorJson('Invalid credentials', ERROR_CODES.INVALID_CREDENTIALS));
      return;
    }

    const studentDetail = await prismaClient.studentDetail.findUnique({
      where: { user_id: userRecord.id },
    });

    // Fetch the first user role associated with the given user_id and include the related role details
    const userRole = await prismaClient.userRole.findFirst({
      where: { user_id: userRecord.id },
      include: { role: true }, // Fetch associated role details in a single query
    });

    if (!userRole) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'No role assigned to this user',
            ERROR_CODES.USER_ROLE_NOT_FOUND
          )
        );
      return;
    }

    const tokenPayload: TokenPayload = {
      user_id: userRecord.id,
      // full_name: userRecord.full_name ?? "user",
      role_name: userRole.role.name,
    };
    const accessToken = createAccessToken(
      tokenPayload,
      ACCESS_TOKEN_EXPIRE_MINUTES
    );

    const now = toZonedTime(new Date(), TZ_INDIA); // Convert to Indian timezone

    // Update login status record.
    await prismaClient.user.update({
      where: { id: userRecord.id },
      data: { lastlogin: now },
    });

    logAuthEvent({
      event: 'USER_LOGIN_SUCCESS',
      level: LOGGING_INFO,
      user: {
        id: userRecord.id,
        email: userRecord.email,
        role: userRole.role.name,
      },
      req_ip: req.ip ?? 'unkwown',
    });

    // Build the response payload.
    const result = {
      success: true,
      message: 'Login Successful',
      full_name: userRecord.full_name,
      email: userRecord.email,
      user_id: userRecord.id,
      role_id: userRole.role_id,
      user_detail_id: studentDetail ? studentDetail.id : '',
      role_name: userRole.role.name,
      expire_minutes: ACCESS_TOKEN_EXPIRE_MINUTES,
      current_timestamp: format(now, "yyyy-MM-dd'T'HH:mm:ssXXX", {
        timeZone: TZ_INDIA,
      }),
      access_token: accessToken,
      token_type: 'Bearer',
    };

    res.status(STATUS_CODES.SELECT_SUCCESS).json(result);
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(errorJson('Failed to log in user', ERROR_CODES.LOGIN_FAILED));
  }
}

export async function checkLoginStatus(
  req: Request,
  res: Response,
  userId: string
): Promise<void> {
  try {
    if (!userId) {
      res
        .status(STATUS_CODES.BAD_REQUEST)
        .json(
          errorJson(
            'User ID is required',
            ERROR_CODES.MISSING_REQUIRED_FIELDS
          )
        );
      return;
    }
    const userLoginDetail = await prismaClient.user.findFirst({
      where: { id: userId },
      select: { lastlogin: true },
    });

    if (!userLoginDetail || !userLoginDetail.lastlogin) {
      res
        .status(STATUS_CODES.SELECT_FAILURE)
        .json(
          errorJson(
            'User not found or has never logged in',
            ERROR_CODES.LOGIN_HISTORY_NOT_FOUND
          )
        );
      return;
    }

    const lastLogin = new Date(userLoginDetail.lastlogin);
    const currentTime = new Date();
    const timeElapsed =
      (currentTime.getTime() - lastLogin.getTime()) / (1000 * 60); // Convert ms to minutes

    if (timeElapsed > ACCESS_TOKEN_EXPIRE_MINUTES) {
      res
        .status(STATUS_CODES.UNAUTHORIZED)
        .json(errorJson('User logged out!', ERROR_CODES.SESSION_EXPIRED));
      return;
    }

    const timeLeft = ACCESS_TOKEN_EXPIRE_MINUTES - Math.floor(timeElapsed);

    res.status(STATUS_CODES.SELECT_SUCCESS).json({
      success: true,
      message: 'User logged in!',
      time_left: timeLeft,
    });
  } catch (error) {
    res
      .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
      .json(
        errorJson(
          'Failed to check login status',
          ERROR_CODES.LOGIN_STATUS_CHECK_FAILED
        )
      );
  }
}
