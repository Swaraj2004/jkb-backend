import { ErrorRequestHandler, RequestHandler } from 'express';
import { errorJson } from '../utils/common_funcs';
import { ERROR_CODES, STATUS_CODES } from '../utils/consts';
import logger from '../logging/logger';

export const notFoundHandler: RequestHandler = (_req, res): void => {
  res
    .status(STATUS_CODES.SELECT_FAILURE)
    .json(errorJson('Route not found', ERROR_CODES.ROUTE_NOT_FOUND));
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const errorType =
    typeof error === 'object' && error !== null && 'type' in error
      ? error.type
      : undefined;
  const errorMessage =
    error instanceof Error ? error.message : undefined;

  if (errorType === 'entity.parse.failed') {
    res
      .status(STATUS_CODES.BAD_REQUEST)
      .json(errorJson('Request body contains invalid JSON', ERROR_CODES.INVALID_JSON));
    return;
  }

  if (errorType === 'entity.too.large') {
    res
      .status(STATUS_CODES.PAYLOAD_TOO_LARGE)
      .json(
        errorJson(
          'Request body is too large',
          ERROR_CODES.REQUEST_ENTITY_TOO_LARGE
        )
      );
    return;
  }

  if (errorMessage === 'Not allowed by CORS') {
    res
      .status(STATUS_CODES.FORBIDDEN_REQUEST)
      .json(
        errorJson(
          'Origin is not allowed',
          ERROR_CODES.CORS_ORIGIN_DENIED
        )
      );
    return;
  }

  logger.error('Unhandled request error', {
    error_code: ERROR_CODES.INTERNAL_SERVER_ERROR,
    status: STATUS_CODES.INTERNAL_SERVER_ERROR,
  });
  res
    .status(STATUS_CODES.INTERNAL_SERVER_ERROR)
    .json(
      errorJson(
        'An unexpected error occurred',
        ERROR_CODES.INTERNAL_SERVER_ERROR
      )
    );
};
