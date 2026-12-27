# JKB Backend — API Architecture & Route Documentation

Welcome to the official developer and API documentation for the **JKB Education Group Backend** (`jkb-backend`). This documentation serves as a comprehensive, human-readable reference for backend engineers, frontend developers, DevOps, and QA testers.

---

## 🏛 System Overview & Architecture

The JKB Backend is built with **Node.js**, **Express**, **TypeScript**, and **Prisma ORM**, backed by a **PostgreSQL** database (hosted via Supabase), **Redis** for in-memory caching and session states, **Winston** with daily log rotation for audit trails, **Nodemailer** for email delivery & OTP verification, and Google **Gemini 2.5 Flash API** for AI-driven career and branch recommendations.

```mermaid
graph TD
    Client[Web / Mobile Clients] -->|HTTPS Requests| Server[Express Server (server.ts)]
    Server -->|CORS, CookieParser, JSON Parser| Middlewares[Auth & Role Middlewares]
    Middlewares -->|Protected Handlers| Controllers[Controllers Layer]
    Controllers -->|ORM Queries & Transactions| Prisma[Prisma Client (PostgreSQL)]
    Controllers -->|Status Caching & Timers| Redis[Redis Client]
    Controllers -->|Audit Logs| Winston[Winston Daily Rotate Logger]
    Controllers -->|Email & OTPs| Nodemailer[SMTP / Gmail Service]
    Controllers -->|AI Recommendations| Gemini[Google Gemini AI API]
```

---

## 🚀 Server Entry Point (`src/server.ts`)

- **Entry Point**: [src/server.ts](../src/server.ts)
- **Port**: Configurable via `process.env.PORT` (defaults to `8000`).
- **Proxy Configuration**: `app.set('trust proxy', 1)` enables reverse-proxy trust for client IP resolution in logging and rate limiting.
- **CORS Configuration**: Dynamic origin evaluation matching comma-separated whitelist in `process.env.HOST_URLS` with `credentials: true`.
- **API Documentation**: Interactive Swagger UI mounted at `/docs` using Swagger OpenAPI 3.0 specs.
- **Global API errors**: Malformed JSON (`400 invalid_json`), oversized request bodies (`413 request_entity_too_large`), denied CORS origins (`403 cors_origin_denied`), unmatched routes (`404 route_not_found`), and unexpected failures (`500 internal_server_error`) use the standard error envelope. Endpoint-specific and auth errors are listed in each module document.

---

## 🗺 API Route Mounting Matrix

All core API routes are versioned under `/api/v3`. The table below outlines each route module, its base path in [server.ts](../src/server.ts), controller source, and documentation link.

| # | Route File | Mount Base URL | Controller(s) | Documentation |
|---|------------|----------------|---------------|---------------|
| 1 | [attendanceRoutes.ts](../src/routes/attendanceRoutes.ts) | `/api/v3` | [attendanceController.ts](../src/controllers/attendanceController.ts) | [attendanceRoutes.md](./attendanceRoutes.md) |
| 2 | [branchRoutes.ts](../src/routes/branchRoutes.ts) | `/api/v3/admin/branches` | [branchController.ts](../src/controllers/branchController.ts) | [branchRoutes.md](./branchRoutes.md) |
| 3 | [coursePackageRoutes.ts](../src/routes/coursePackageRoutes.ts) | `/api/v3/admin` | [coursePackageController.ts](../src/controllers/coursePackageController.ts) | [coursePackageRoutes.md](./coursePackageRoutes.md) |
| 4 | [loginRoutes.ts](../src/routes/loginRoutes.ts) | `/api/v3/auth` | [loginController.ts](../src/controllers/loginController.ts), [send_email.ts](../src/utils/send_email.ts) | [loginRoutes.md](./loginRoutes.md) |
| 5 | [mhai_routes.ts](../src/routes/mhai_routes.ts) | `/api/v3` | [mhai_controller.ts](../src/controllers/mhai_controller.ts) | [mhai_routes.md](./mhai_routes.md) |
| 6 | [miscellaneousRoutes.ts](../src/routes/miscellaneousRoutes.ts) | `/api/v3` | [miscellaneousController.ts](../src/controllers/miscellaneousController.ts) | [miscellaneousRoutes.md](./miscellaneousRoutes.md) |
| 7 | [paymentRoutes.ts](../src/routes/paymentRoutes.ts) | `/api/v3` | [paymentController.ts](../src/controllers/paymentController.ts) | [paymentRoutes.md](./paymentRoutes.md) |
| 8 | [predictRoutes.ts](../src/routes/predictRoutes.ts) | Unmounted (Legacy) | Legacy stub handlers | [predictRoutes.md](./predictRoutes.md) |
| 9 | [productRoutes.ts](../src/routes/productRoutes.ts) | `/api/v3/api/products` | [batchController.ts](../src/controllers/batchController.ts) | [productRoutes.md](./productRoutes.md) |
| 10 | [professorRoutes.ts](../src/routes/professorRoutes.ts) | `/api/v3/professor` | [professorController.ts](../src/controllers/professorController.ts), [batchController.ts](../src/controllers/batchController.ts) | [professorRoutes.md](./professorRoutes.md) |
| 11 | [roleRoutes.ts](../src/routes/roleRoutes.ts) | `/api/v3/auth` | [roleController.ts](../src/controllers/roleController.ts) | [roleRoutes.md](./roleRoutes.md) |
| 12 | [studentDetailsRoutes.ts](../src/routes/studentDetailsRoutes.ts) | `/api/v3/student-details` | [studentDetailsController.ts](../src/controllers/studentDetailsController.ts) | [studentDetailsRoutes.md](./studentDetailsRoutes.md) |
| 13 | [subjectRoutes.ts](../src/routes/subjectRoutes.ts) | `/api/v3/admin` | [subjectController.ts](../src/controllers/subjectController.ts) | [subjectRoutes.md](./subjectRoutes.md) |
| 14 | [testRoutes.ts](../src/routes/testRoutes.ts) | `/api/v3/` | [testController.ts](../src/controllers/testController.ts) | [testRoutes.md](./testRoutes.md) |
| 15 | [userRoutes.ts](../src/routes/userRoutes.ts) | `/api/v3/auth/users` | [userController.ts](../src/controllers/userController.ts) | [userRoutes.md](./userRoutes.md) |

---

## 🔐 Authentication & Authorization Architecture

### 1. Token Specification
- **Algorithm**: HS256 by default; optionally configured by `process.env.ALGORITHM` in [consts.ts](../src/utils/consts.ts).
- **Secret**: Required `process.env.SECRET_KEY`; the server refuses to start without it and does not use a fallback secret.
- **Expiration**: Defaults to 30 minutes in [jwt_token.ts](../src/utils/jwt_token.ts), while [loginController.ts](../src/controllers/loginController.ts) generates 24-hour access tokens (`ACCESS_TOKEN_EXPIRE_MINUTES = 86400`).
- **Payload Schema (`TokenPayload`)**:
  ```typescript
  export interface TokenPayload {
    user_id: string;   // UUID of the User record in database
    role_name: string; // 'student' | 'professor' | 'admin' | 'super_admin'
  }
  ```

### 2. Middleware Chain ([src/middlewares/authMiddleware.ts](../src/middlewares/authMiddleware.ts)
1. `authMiddleware`:
   - Inspects `Authorization: Bearer <token>` HTTP header.
   - Verifies cryptographic signature and decodes payload into `req.user`.
   - Missing or non-Bearer header → `401` `{ "success": false, "message": "Authorization header is missing or invalid. Expected Bearer token", "error": "auth_header_missing" }`.
   - Invalid or expired token → `401` `{ "success": false, "message": "Unauthorized: Invalid or expired token", "error": "invalid_token" }`.
2. `authorizeRoles(allowedRoles: string[])`:
   - Grants automatic access to `super_admin` (`SUPER_ADMIN_ROLE`).
   - Checks if `req.user.role_name` exists within `allowedRoles`.
   - Missing `req.user` → `401` `{ "success": false, "message": "Unauthorized", "error": "unauthorized" }`.
   - Role not allowed → `403` `{ "success": false, "message": "Forbidden: Access denied", "error": "forbidden" }`.

### 3. Role Hierarchy & Primary Capabilities
```
                 ┌─────────────────┐
                 │   super_admin   │ (Full system bypass & management)
                 └────────┬────────┘
                          │
          ┌───────────────┴───────────────┐
          ▼                               ▼
    ┌───────────┐                   ┌───────────┐
    │   admin   │                   │ professor │
    └─────┬─────┘                   └─────┬─────┘
          │ (CRUD packages, fees,         │ (Manages assigned lectures,
          │  branches, subjects,          │  batches, tests & marks
          │  students, payments)          │  attendance)
          │                               │
          └───────────────┬───────────────┘
                          ▼
                    ┌───────────┐
                    │  student  │ (Views enrolled batches, tests,
                    └───────────┘  submits MCQs, pays fees)
```

---

## 🗄 Prisma Data Models & Core Relationships

Located in [prisma/schema.prisma](../prisma/schema.prisma):

```mermaid
erDiagram
    User ||--o{ UserRole : has
    Role ||--o{ UserRole : defines
    User ||--o| StudentDetail : "profile (1:1)"
    User ||--o{ Payment : "created_by / student"
    User ||--o{ Lecture : "professor"
    User ||--o{ BatchProfessor : "assigned_to"
    User ||--o{ SubjectProfessor : "teaches"
    User ||--o{ Test : "creates"
    User ||--o{ TestSubmission : "submits"

    Branch ||--o{ StudentDetail : "belongs_to"
    StudentDetail ||--o{ Attendance : "records"
    StudentDetail ||--o{ StudentBatch : "enrolled"
    StudentDetail ||--o{ StudentSubject : "studies"
    StudentDetail ||--o{ StudentPackage : "enrolled"
    StudentDetail ||--o{ Fee : "owes"

    Fee ||--o{ Payment : "settled_by"
    Fee ||--o{ SubjectPayment : "tracks"
    Fee ||--o{ PackagePayment : "tracks"

    Package ||--o{ PackageSubject : "contains"
    Subject ||--o{ PackageSubject : "included_in"
    Subject ||--o{ Batch : "has"
    Batch ||--o{ Lecture : "contains"
    Batch ||--o{ StudentBatch : "members"
    Batch ||--o{ BatchProfessor : "instructors"

    Lecture ||--o{ Attendance : "logs"

    Test ||--o{ TestQuestion : "contains"
    TestQuestion ||--o{ QuestionOption : "has"
    Test ||--o{ TestSubmission : "receives"
    TestSubmission ||--o{ TestSubmissionAnswer : "answers"
```

---

## 📦 Global Utilities, Constants & Shared Services

### 1. Common Response Formatters ([src/utils/common_funcs.ts](../src/utils/common_funcs.ts)
- **`successJson(message: string, result: any)`**: Returns `{ success: true, message, result }`.
- **`errorJson(message: string, error: ErrorCode)`**: Returns `{ success: false, message, error }` where `error` is a standardized `snake_case` string from `ERROR_CODES` in [src/utils/consts.ts](../src/utils/consts.ts).
- **`generateOTP(length: number = 4)`**: Numerical OTP generator.

### 2. Standardized Error Codes (`ERROR_CODES` in [src/utils/consts.ts](../src/utils/consts.ts)
Every error response includes both a human-readable `message` and a machine-readable `snake_case` error code in `error`. Each route document ends with **Error codes returned by each endpoint**, listing the live status, message, and `error` value for that route.

```json
{
  "success": false,
  "message": "Invalid credentials",
  "error": "invalid_credentials"
}
```

| Domain | Codes |
|---|---|
| General / Validation | `missing_required_fields`, `invalid_input`, `invalid_email_format`, `invalid_date_format`, `invalid_year`, `invalid_pagination`, `invalid_foreign_key`, `invalid_json`, `request_entity_too_large` |
| Auth & OTP | `auth_header_missing`, `invalid_token`, `unauthorized`, `forbidden`, `invalid_credentials`, `session_expired`, `login_history_not_found`, `login_failed`, `login_status_check_failed`, `otp_not_found`, `invalid_otp`, `email_send_failed`, `otp_send_failed`, `otp_verify_failed`, `password_reset_failed` |
| Users, Roles & Professors | `user_not_found`, `user_already_exists`, `user_role_not_found`, `user_create_failed`, `user_fetch_failed`, `user_update_failed`, `user_delete_failed`, `user_identifier_missing`, `super_admin_protected`, `role_not_found`, `role_already_exists`, `role_create_failed`, `role_fetch_failed`, `role_update_failed`, `role_delete_failed`, `professor_not_found`, `professor_fetch_failed` |
| Student Details | `student_not_found`, `student_already_exists`, `student_detail_required`, `student_fee_edit_forbidden`, `student_create_failed`, `student_fetch_failed`, `student_update_failed`, `student_delete_failed` |
| Branches | `branch_not_found`, `branch_create_failed`, `branch_fetch_failed`, `branch_update_failed`, `branch_delete_failed` |
| Course Packages | `package_not_found`, `package_create_failed`, `package_fetch_failed`, `package_update_failed`, `package_delete_failed` |
| Subjects & Enrollment | `subject_not_found`, `subject_create_failed`, `subject_fetch_failed`, `subject_update_failed`, `subject_delete_failed`, `enrollment_locked_by_payment`, `enrollment_update_failed` |
| Batches & Lectures | `batch_not_found`, `batch_not_assigned`, `batch_not_enrolled`, `batch_create_failed`, `batch_fetch_failed`, `batch_update_failed`, `batch_delete_failed`, `lecture_not_found`, `lecture_ownership_denied`, `lecture_create_failed`, `lecture_fetch_failed`, `lecture_update_failed`, `lecture_delete_failed` |
| Attendance | `attendance_closed`, `attendance_rate_limited`, `attendance_mark_failed`, `attendance_fetch_failed`, `attendance_toggle_failed` |
| Fees & Payments | `fee_not_found`, `no_pending_fees`, `payment_not_found`, `payment_user_deleted`, `payment_exceeds_balance`, `fees_exceed_total`, `fees_below_paid`, `payment_create_failed`, `payment_fetch_failed`, `payment_update_failed`, `fee_update_failed` |
| Tests, Questions & Submissions | `test_not_found`, `test_invalid_status`, `test_invalid_start_time`, `test_start_time_past`, `test_timestamp_missing`, `test_not_started`, `test_time_over`, `test_not_in_progress`, `test_create_failed`, `test_fetch_failed`, `test_update_failed`, `test_delete_failed`, `question_not_found`, `question_create_failed`, `question_fetch_failed`, `question_update_failed`, `question_delete_failed`, `submission_not_found`, `submission_already_finalized`, `duplicate_submission`, `submission_save_failed`, `submission_submit_failed`, `submission_fetch_failed` |
| College Predictor, AI & Enquiries | `college_fetch_failed`, `ai_response_failed`, `enquiry_already_exists`, `enquiry_create_failed`, `enquiry_fetch_failed`, `lead_create_failed`, `lead_fetch_failed` |
| Transport / Global | `cors_origin_denied`, `route_not_found`, `internal_server_error` |

The terminal Express handlers also standardize transport failures: malformed JSON returns `400 invalid_json`, oversized JSON returns `413 request_entity_too_large`, a denied CORS origin returns `403 cors_origin_denied`, an unmatched URL returns `404 route_not_found`, and an otherwise unhandled server error returns `500 internal_server_error`. These failures use the same `{ "success": false, "message": "...", "error": "..." }` envelope.

### 3. System Constants & HTTP Status Codes ([src/utils/consts.ts](../src/utils/consts.ts)
- `STATUS_CODES`:
  - `CREATE_SUCCESS: 201`, `CREATE_FAILURE: 500`
  - `SELECT_SUCCESS: 200`, `SELECT_FAILURE: 404`
  - `UPDATE_SUCCESS: 200`, `UPDATE_FAILURE: 500`
  - `DELETE_SUCCESS: 200`, `DELETE_FAILURE: 500`
  - `BAD_REQUEST: 400`, `UNAUTHORIZED: 401`, `FORBIDDEN_REQUEST: 403`, `CONFLICT: 409`, `TOO_MANY_REQUESTS: 429`, `PAYLOAD_TOO_LARGE: 413`, `INTERNAL_SERVER_ERROR: 500`
- `TZ_INDIA`: `'Asia/Kolkata'` timezone for financial and timestamp operations.
- `SALT: 10`: Bcrypt password hashing salt rounds.
- `ATTENDANCE_WAIT_TIME: 2`: Minimum wait time (in minutes) required between sequential attendance marking submissions.

### 3. Audit Logging System ([src/logging/logger.ts](../src/logging/logger.ts)
- Configured using **Winston** and **winston-daily-rotate-file**.
- Writes compressed daily log files to `logs/auth-%DATE%.log` with max size `5MB`.
- Logs structured events: `USER_LOGIN_SUCCESS`, `USER_CREATED`, `USER_DELETED`, etc., containing user ID, email, role, and client IP.

### 4. Redis Client ([src/utils/redisClient.ts](../src/utils/redisClient.ts)
- Used for caching active test statuses and session countdowns.
- Automatic connection handling with graceful fallbacks if the Redis daemon is offline.

### 5. Email & Notification Subsystem ([src/utils/send_email.ts](../src/utils/send_email.ts)
- Configured with **Nodemailer** over SMTP port `587` or `465`.
- Handles password reset OTP generation, email dispatching, OTP verification, and markdown-rendered AI career prediction reports.

---
