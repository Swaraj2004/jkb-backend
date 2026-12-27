export const TZ_INDIA = 'Asia/Kolkata';
export const ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 60 * 24;
export const SECRET_KEY = process.env.SECRET_KEY;
type HmacAlgorithm = 'HS256' | 'HS384' | 'HS512';
const isHmacAlgorithm = (value: string): value is HmacAlgorithm =>
  value === 'HS256' || value === 'HS384' || value === 'HS512';
const configuredAlgorithm = process.env.ALGORITHM?.trim() || 'HS256';
if (!isHmacAlgorithm(configuredAlgorithm)) {
  throw new Error('ALGORITHM must be HS256, HS384, or HS512');
}
export const ALGORITHM = configuredAlgorithm;
export const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD;
export const GEMINI_API_KEYS = process.env.GEMINI_API_KEYS?.split(',') || [];
export const gemini_url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=`;
// export const gemini_url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=`;
export const SALT = 10; // , here 10 is the round of salt that will be added to hash

export const fromEmail = process.env.FROM_EMAIL || 'personalmail@gmail.com';
export const smtpServer = process.env.SMTP_SERVER || 'smtp.gmail.com';
export const smtpPort = parseInt(process.env.SMTP_PORT || '587');
export const emailPassword = process.env.GMAIL_APP_PASSWORD;
// const BRANCH_COLLECTION_NAME = 'branches'; // Define your collection name
// const COURSEPACKAGE_COLLECTION_NAME = 'coursePackages'; // Define your collection name
// const STUDENT_DETAIL_COLLECTION_NAME = 'studentDetails'; // Define your student detail collection name
// const USER_COLLECTION_NAME = 'users'; // Define your user collection name
// const PAYMENT_COLLECTION_NAME = 'payments'; // Define your collection name
// const ROLE_COLLECTION_NAME = 'roles'; // Define your role collection name
// const SUBJECT_COLLECTION_NAME = 'subjects'; // Define your subject collection name
export const SUPER_ADMIN_ROLE = 'super_admin'; // Define your authorization roles
export const STUDENT_ROLE = 'student';
export const PROFESSOR_ROLE = 'professor';
export const  ADMIN_ROLE = 'admin';
export const DEFAULT_QUERRY_OFFSET = 0;
export const DEFAULT_QUERRY_LIMIT = 50;
export const GET_ALTERNATIVE = 'alternative';
export const STATUS_CODES = {
  CREATE_SUCCESS: 201,
  CREATE_FAILURE: 500,

  SELECT_SUCCESS: 200,
  SELECT_FAILURE: 404,

  UPDATE_SUCCESS: 200,
  UPDATE_FAILURE: 500,

  DELETE_SUCCESS: 200,
  DELETE_FAILURE: 500,

  BAD_REQUEST: 400,
  FORBIDDEN_REQUEST: 403,
  UNAUTHORIZED: 401,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  PAYLOAD_TOO_LARGE: 413,
  INTERNAL_SERVER_ERROR: 500,
};

export const ERROR_CODES = {
  // General / Validation
  MISSING_REQUIRED_FIELDS: 'missing_required_fields',
  INVALID_INPUT: 'invalid_input',
  INVALID_EMAIL_FORMAT: 'invalid_email_format',
  INVALID_DATE_FORMAT: 'invalid_date_format',
  INVALID_YEAR: 'invalid_year',
  INVALID_PAGINATION: 'invalid_pagination',
  INVALID_FOREIGN_KEY: 'invalid_foreign_key',
  INVALID_JSON: 'invalid_json',
  REQUEST_ENTITY_TOO_LARGE: 'request_entity_too_large',
  CORS_ORIGIN_DENIED: 'cors_origin_denied',
  ROUTE_NOT_FOUND: 'route_not_found',
  INTERNAL_SERVER_ERROR: 'internal_server_error',

  // Auth & Authorization
  AUTH_HEADER_MISSING: 'auth_header_missing',
  INVALID_TOKEN: 'invalid_token',
  UNAUTHORIZED: 'unauthorized',
  FORBIDDEN: 'forbidden',
  INVALID_CREDENTIALS: 'invalid_credentials',
  SESSION_EXPIRED: 'session_expired',
  LOGIN_HISTORY_NOT_FOUND: 'login_history_not_found',
  LOGIN_FAILED: 'login_failed',
  LOGIN_STATUS_CHECK_FAILED: 'login_status_check_failed',
  OTP_NOT_FOUND: 'otp_not_found',
  INVALID_OTP: 'invalid_otp',
  EMAIL_SEND_FAILED: 'email_send_failed',
  OTP_SEND_FAILED: 'otp_send_failed',
  OTP_VERIFY_FAILED: 'otp_verify_failed',
  PASSWORD_RESET_FAILED: 'password_reset_failed',

  // Users & Roles
  USER_NOT_FOUND: 'user_not_found',
  USER_ALREADY_EXISTS: 'user_already_exists',
  USER_ROLE_NOT_FOUND: 'user_role_not_found',
  USER_CREATE_FAILED: 'user_create_failed',
  USER_FETCH_FAILED: 'user_fetch_failed',
  USER_UPDATE_FAILED: 'user_update_failed',
  USER_DELETE_FAILED: 'user_delete_failed',
  USER_IDENTIFIER_MISSING: 'user_identifier_missing',
  SUPER_ADMIN_PROTECTED: 'super_admin_protected',
  ROLE_NOT_FOUND: 'role_not_found',
  ROLE_ALREADY_EXISTS: 'role_already_exists',
  ROLE_CREATE_FAILED: 'role_create_failed',
  ROLE_FETCH_FAILED: 'role_fetch_failed',
  ROLE_UPDATE_FAILED: 'role_update_failed',
  ROLE_DELETE_FAILED: 'role_delete_failed',
  PROFESSOR_NOT_FOUND: 'professor_not_found',
  PROFESSOR_FETCH_FAILED: 'professor_fetch_failed',

  // Student Details
  STUDENT_NOT_FOUND: 'student_not_found',
  STUDENT_ALREADY_EXISTS: 'student_already_exists',
  STUDENT_DETAIL_REQUIRED: 'student_detail_required',
  STUDENT_FEE_EDIT_FORBIDDEN: 'student_fee_edit_forbidden',
  STUDENT_CREATE_FAILED: 'student_create_failed',
  STUDENT_FETCH_FAILED: 'student_fetch_failed',
  STUDENT_UPDATE_FAILED: 'student_update_failed',
  STUDENT_DELETE_FAILED: 'student_delete_failed',

  // Branches
  BRANCH_NOT_FOUND: 'branch_not_found',
  BRANCH_CREATE_FAILED: 'branch_create_failed',
  BRANCH_FETCH_FAILED: 'branch_fetch_failed',
  BRANCH_UPDATE_FAILED: 'branch_update_failed',
  BRANCH_DELETE_FAILED: 'branch_delete_failed',

  // Course Packages
  PACKAGE_NOT_FOUND: 'package_not_found',
  PACKAGE_CREATE_FAILED: 'package_create_failed',
  PACKAGE_FETCH_FAILED: 'package_fetch_failed',
  PACKAGE_UPDATE_FAILED: 'package_update_failed',
  PACKAGE_DELETE_FAILED: 'package_delete_failed',

  // Subjects
  SUBJECT_NOT_FOUND: 'subject_not_found',
  SUBJECT_CREATE_FAILED: 'subject_create_failed',
  SUBJECT_FETCH_FAILED: 'subject_fetch_failed',
  SUBJECT_UPDATE_FAILED: 'subject_update_failed',
  SUBJECT_DELETE_FAILED: 'subject_delete_failed',
  ENROLLMENT_LOCKED_BY_PAYMENT: 'enrollment_locked_by_payment',
  ENROLLMENT_UPDATE_FAILED: 'enrollment_update_failed',

  // Batches & Lectures
  BATCH_NOT_FOUND: 'batch_not_found',
  BATCH_NOT_ASSIGNED: 'batch_not_assigned',
  BATCH_NOT_ENROLLED: 'batch_not_enrolled',
  BATCH_CREATE_FAILED: 'batch_create_failed',
  BATCH_FETCH_FAILED: 'batch_fetch_failed',
  BATCH_UPDATE_FAILED: 'batch_update_failed',
  BATCH_DELETE_FAILED: 'batch_delete_failed',
  LECTURE_NOT_FOUND: 'lecture_not_found',
  LECTURE_OWNERSHIP_DENIED: 'lecture_ownership_denied',
  LECTURE_CREATE_FAILED: 'lecture_create_failed',
  LECTURE_FETCH_FAILED: 'lecture_fetch_failed',
  LECTURE_UPDATE_FAILED: 'lecture_update_failed',
  LECTURE_DELETE_FAILED: 'lecture_delete_failed',

  // Attendance
  ATTENDANCE_CLOSED: 'attendance_closed',
  ATTENDANCE_RATE_LIMITED: 'attendance_rate_limited',
  ATTENDANCE_MARK_FAILED: 'attendance_mark_failed',
  ATTENDANCE_FETCH_FAILED: 'attendance_fetch_failed',
  ATTENDANCE_TOGGLE_FAILED: 'attendance_toggle_failed',

  // Fees & Payments
  FEE_NOT_FOUND: 'fee_not_found',
  NO_PENDING_FEES: 'no_pending_fees',
  PAYMENT_NOT_FOUND: 'payment_not_found',
  PAYMENT_USER_DELETED: 'payment_user_deleted',
  PAYMENT_EXCEEDS_BALANCE: 'payment_exceeds_balance',
  FEES_EXCEED_TOTAL: 'fees_exceed_total',
  FEES_BELOW_PAID: 'fees_below_paid',
  PAYMENT_CREATE_FAILED: 'payment_create_failed',
  PAYMENT_FETCH_FAILED: 'payment_fetch_failed',
  PAYMENT_UPDATE_FAILED: 'payment_update_failed',
  FEE_UPDATE_FAILED: 'fee_update_failed',

  // Tests, Questions & Submissions
  TEST_NOT_FOUND: 'test_not_found',
  TEST_INVALID_STATUS: 'test_invalid_status',
  TEST_INVALID_START_TIME: 'test_invalid_start_time',
  TEST_START_TIME_PAST: 'test_start_time_past',
  TEST_TIMESTAMP_MISSING: 'test_timestamp_missing',
  TEST_NOT_STARTED: 'test_not_started',
  TEST_TIME_OVER: 'test_time_over',
  TEST_NOT_IN_PROGRESS: 'test_not_in_progress',
  TEST_CREATE_FAILED: 'test_create_failed',
  TEST_FETCH_FAILED: 'test_fetch_failed',
  TEST_UPDATE_FAILED: 'test_update_failed',
  TEST_DELETE_FAILED: 'test_delete_failed',
  QUESTION_NOT_FOUND: 'question_not_found',
  QUESTION_CREATE_FAILED: 'question_create_failed',
  QUESTION_FETCH_FAILED: 'question_fetch_failed',
  QUESTION_UPDATE_FAILED: 'question_update_failed',
  QUESTION_DELETE_FAILED: 'question_delete_failed',
  SUBMISSION_NOT_FOUND: 'submission_not_found',
  SUBMISSION_ALREADY_FINALIZED: 'submission_already_finalized',
  DUPLICATE_SUBMISSION: 'duplicate_submission',
  SUBMISSION_SAVE_FAILED: 'submission_save_failed',
  SUBMISSION_SUBMIT_FAILED: 'submission_submit_failed',
  SUBMISSION_FETCH_FAILED: 'submission_fetch_failed',

  // College Predictor, AI & Enquiries
  COLLEGE_FETCH_FAILED: 'college_fetch_failed',
  AI_RESPONSE_FAILED: 'ai_response_failed',
  ENQUIRY_ALREADY_EXISTS: 'enquiry_already_exists',
  ENQUIRY_CREATE_FAILED: 'enquiry_create_failed',
  ENQUIRY_FETCH_FAILED: 'enquiry_fetch_failed',
  LEAD_CREATE_FAILED: 'lead_create_failed',
  LEAD_FETCH_FAILED: 'lead_fetch_failed',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
// const LECTURE_COLLECTION_NAME = 'lectures'; // Define your lecture collection name
// const ATTENDANCE_COLLECTION_NAME = 'attendance'; // Define your attendance collection name
export const ATTENDANCE_WAIT_TIME = 2; // in minutes
export const LOGGING_INFO = 'info';
export const MAX_LOG_FILE_SIZE = '5m';
