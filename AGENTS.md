# JKB Backend Agent Guide

This guide describes the current repository implementation for frontend and
backend coding agents. It is not a substitute for endpoint-specific details:
**before changing or integrating an endpoint, inspect its route, controller,
middleware, and linked documentation together.** Treat executable code as the
source of truth where docs disagree. Do not infer behavior from Swagger alone.

## Contents

- [Backend overview](#backend-overview)
- [Setup, environment, and commands](#setup-environment-and-commands)
- [Frontend integration](#frontend-integration)
- [Mounted API endpoint index](#mounted-api-endpoint-index)
- [Backend development conventions](#backend-development-conventions)
- [Security rules and verified caveats](#security-rules-and-verified-caveats)
- [Documentation discrepancies and unverified items](#documentation-discrepancies-and-unverified-items)

## Backend overview

### Stack and architecture

- Node.js with TypeScript, Express 4, and CommonJS output.
- Prisma 6 with PostgreSQL; `prisma/schema.prisma` reads `DATABASE_URL`.
- JWTs are signed and verified with `jsonwebtoken`; passwords are hashed and
  compared with `bcrypt`.
- Redis is used by test-status logic. Nodemailer sends email, and the
  college-prediction/enquiry handlers call the Google Gemini API.
- Swagger UI is configured at `/docs` from JSDoc annotations in route files.
- Winston with daily file rotation writes application audit logs under `logs/`.

### Project layout

| Path | Responsibility |
|---|---|
| `src/server.ts` | Loads dotenv, configures Express/CORS/JSON/cookies, mounts routes and Swagger, and installs terminal error handlers. |
| `src/routes/` | Express routers, endpoint paths, authentication/role middleware, and request-to-controller wiring. |
| `src/controllers/` | Endpoint business logic, Prisma operations, validation, and HTTP responses. |
| `src/middlewares/` | JWT authentication/authorization and global transport/error handling. |
| `src/models/` | TypeScript request/DTO and logging types; these types do not validate runtime input by themselves. |
| `src/utils/` | Prisma singleton, JWT helpers, constants/error codes, response helpers, Redis, email, and prompts. |
| `src/logging/` | Winston logger and audit-event helper. |
| `src/swagger/` | Swagger/OpenAPI configuration. |
| `prisma/schema.prisma` | PostgreSQL schema, models, relations, enums, and Prisma Client generator. |
| `prisma/migrations/` | Checked-in PostgreSQL migration history (31 migration directories were present when this guide was authored). |
| `docs/` | Module API documentation. Read the relevant file before integration or edits. |
| `dist/` | TypeScript build output; ignored by Git. |

There is no dedicated service directory. Existing business logic lives mainly
in controllers and shared utilities; follow the nearest existing module pattern
instead of introducing a new layer by default.

### Startup and API base paths

`npm run dev` invokes Nodemon and `ts-node` on `src/server.ts`. The server
requires `SECRET_KEY` during startup. The configured `PORT` is used, defaulting
to `8000`. The current mounted API routes use `/api/v3`; `/` is a plain-text
server-running response and `/docs` is Swagger UI. `predictRoutes.ts` is
unmounted legacy code, not an active API.

The application creates one Prisma Client in `src/utils/database.ts`. Its
connection probe is commented out; no database connection is established or
verified merely by starting the server or validating the schema.

## Setup, environment, and commands

### Environment variables

Never put actual values, tokens, passwords, or connection strings in source,
documentation, logs, examples, or commits. `.env` and `.env.*` are ignored by
Git; provide values through the local environment or an untracked environment
file.

| Variable | Requiredness and use in the current code |
|---|---|
| `DATABASE_URL` | Required by Prisma's PostgreSQL datasource when database operations run. It is not read through `process.env` in TypeScript; Prisma reads it from the schema configuration. |
| `SECRET_KEY` | Required at server startup and by JWT helpers. No fallback secret is used. |
| `ALGORITHM` | Optional; defaults to `HS256`. Only `HS256`, `HS384`, and `HS512` are accepted; an unsupported value throws during module initialization. |
| `PORT` | Optional; defaults to `8000`. |
| `HOST_URLS` | Optional comma-separated CORS origin allowlist. An absent value produces an empty allowlist; requests without an `Origin` are allowed, while browser origins must match an entry. |
| `FROM_EMAIL` | Optional sender setting; the source contains a fallback. Configure intentionally for mail delivery. |
| `GMAIL_APP_PASSWORD` | Used as the SMTP password. It is not required to start the server, but mail sending needs valid SMTP credentials. |
| `SMTP_SERVER` | Optional SMTP host; the source supplies a fallback. |
| `SMTP_PORT` | Optional SMTP port; defaults to `587` and is parsed as an integer. |
| `GEMINI_API_KEYS` | Optional comma-separated Gemini API keys. AI prediction/enquiry functionality depends on usable keys. |

`src/server.ts` strips one trailing slash from an incoming Origin before
comparing it with the configured entries; configured entries are not similarly
normalized. Avoid trailing slashes in configured origins.

### Commands supported by `package.json`

| Command | Effect |
|---|---|
| `npm install` | Installs the lockfile dependencies and may run allowed dependency install scripts. |
| `npm run dev` | Starts the development server with Nodemon/ts-node. |
| `npm run build` | Runs `tsc`; type-checks and writes output under `dist/`. `tsconfig.json` includes `src/**/*.ts` and excludes `test` and `dist`. |
| `npm start` | Runs `node dist/server.js`; build first. |
| `npm test` | Placeholder that prints “no test specified” and exits unsuccessfully; it is not a configured test suite. |
| `npm run format` | Runs `prettier --write .`; this writes formatting changes across the repository. Do not run it for a narrow task without explicit approval. |

There is no separate `typecheck`, lint, or format-check script. `README.md`
also documents Prisma CLI commands:

- `npx prisma validate` validates the schema; it does not prove database
  reachability or that migrations are applied.
- `npx prisma generate` generates Prisma Client files.
- `npx prisma migrate deploy` applies migrations to the configured database
  and therefore changes database state. Do not run without explicit approval.
- `npx prisma migrate reset` is destructive and erases data. Never run without
  explicit approval.
- `npx prisma studio` opens a database management UI; avoid data edits unless
  specifically authorized.

Do not modify the Prisma schema or migration history as a side effect of an API
task. If a schema change is explicitly requested, inspect the schema and the
entire migration workflow, explain the database impact, and get approval before
applying any migration.

## Frontend integration

### Base URL and requests

Configure the frontend's API base URL from the deployment environment and
append the exact `/api/v3/...` path from the endpoint index below. Do not
hard-code a local host or assume the README's sample port is the server's
default.

Use JSON request bodies where a route/controller expects a body. The server
uses `express.json()` and has no active multipart/file-upload middleware or
file-upload endpoint. Query strings and path parameters are endpoint-specific;
the linked module documentation describes their names and validation.

For protected routes send:

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

Example:

```js
const response = await fetch(`${API_BASE_URL}/api/v3/auth/users`, {
  headers: {
    Authorization: `Bearer ${accessToken}`,
  },
});
const payload = await response.json();
```

The `Content-Type` header is needed when sending JSON bodies. CORS credentials
are enabled on the server, but current authentication middleware reads a Bearer
token from the `Authorization` header.

### Login, roles, expiry, and logout

`POST /api/v3/auth/login-user` is public. Its body is `{ "email": "...",
"password": "..." }`. On success it returns `success`, `message`, `full_name`,
`email`, `user_id`, `role_id`, `user_detail_id`, `role_name`,
`expire_minutes`, `current_timestamp`, `access_token`, and `token_type`
directly; this is not the usual `result` wrapper. Store the token securely and
send it as a Bearer token for protected requests.

The Prisma role enum is `student`, `professor`, `admin`, and `super_admin`.
`authMiddleware` verifies the token and sets `req.user`. `authorizeRoles()`
rejects missing user context with 401, allows `super_admin` regardless of the
provided role list, and otherwise checks the configured role list; a logged-in
role outside that list receives 403. Endpoint-specific ownership checks may
apply in addition to the role middleware.

Login passes the numeric `ACCESS_TOKEN_EXPIRE_MINUTES` constant (`86400`) to
JWT as `expiresIn`, which the JWT library interprets in seconds (24 hours).
The utility's default is 30 minutes, but login overrides it. The unauthenticated
`POST /api/v3/auth/login-status/:user_id` treats the same constant as minutes
(86400 minutes); it is not a substitute for verifying the JWT. The repository
has no logout endpoint or server-side token revocation flow. A frontend can
discard its token on logout, but that does not revoke an already-issued token.

### Request/response conventions

Most handlers use `successJson(message, result)` and return:

```json
{
  "success": true,
  "message": "Human-readable success",
  "result": {}
}
```

The login response is a documented exception; `GET /api/v3/api/products/`
returns a bare JSON array. Do not assume all success bodies are identical.
Dates are serialized as JSON date strings; some APIs accept date-only
`YYYY-MM-DD` values (for example payment date filters), while test scheduling
uses timestamp input. Prisma `Decimal` values appear as strings in documented
examples; preserve decimal precision rather than assuming they are JS numbers.
Use each endpoint's documentation for exact validation, status codes, result
shape, pagination, and formats. There is no global pagination contract; some
enquiry endpoints accept `limit` and `offset`.

### Error contract

Application errors and global transport errors should be handled as:

```json
{
  "success": false,
  "message": "Invalid credentials",
  "error": "invalid_credentials"
}
```

Frontend code should identify errors using the machine-readable `error` value,
not parse `message`. The central source of truth is `ERROR_CODES` in
`src/utils/consts.ts`; use `errorJson()` from `src/utils/common_funcs.ts` in
handlers. Common middleware/transport failures include:

| HTTP | Error code | Meaning |
|---:|---|---|
| 400 | `missing_required_fields`, `invalid_input`, `invalid_json` | Missing or invalid request data, or malformed JSON. |
| 401 | `auth_header_missing`, `invalid_token`, `unauthorized`, `invalid_credentials`, `session_expired` | Missing/invalid authentication or invalid credentials/session. |
| 403 | `forbidden`, `cors_origin_denied` | Authenticated role/ownership denial or disallowed browser origin. |
| 404 | `route_not_found` and endpoint-specific `*_not_found` | No matching route or requested resource missing. |
| 409 | Endpoint-specific conflict codes, including `user_already_exists`, `enquiry_already_exists`, and `enrollment_locked_by_payment` | Existing/conflicting state prevents the operation. |
| 413 | `request_entity_too_large` | JSON request body exceeds the configured parser limit. |
| 429 | `attendance_rate_limited` | Attendance operation is rate-limited by its business rule. |
| 500 | Endpoint-specific `*_failed` or `internal_server_error` | Operation failed; response must not expose internal exception details. |

The current 128 codes defined centrally in `ERROR_CODES` are:

```text
missing_required_fields, invalid_input, invalid_email_format, invalid_date_format, invalid_year, invalid_pagination, invalid_foreign_key, invalid_json, request_entity_too_large, cors_origin_denied, route_not_found, internal_server_error
auth_header_missing, invalid_token, unauthorized, forbidden, invalid_credentials, session_expired, login_history_not_found, login_failed, login_status_check_failed, otp_not_found, invalid_otp, email_send_failed, otp_send_failed, otp_verify_failed, password_reset_failed
user_not_found, user_already_exists, user_role_not_found, user_create_failed, user_fetch_failed, user_update_failed, user_delete_failed, user_identifier_missing, super_admin_protected, role_not_found, role_already_exists, role_create_failed, role_fetch_failed, role_update_failed, role_delete_failed, professor_not_found, professor_fetch_failed
student_not_found, student_already_exists, student_detail_required, student_fee_edit_forbidden, student_create_failed, student_fetch_failed, student_update_failed, student_delete_failed
branch_not_found, branch_create_failed, branch_fetch_failed, branch_update_failed, branch_delete_failed
package_not_found, package_create_failed, package_fetch_failed, package_update_failed, package_delete_failed
subject_not_found, subject_create_failed, subject_fetch_failed, subject_update_failed, subject_delete_failed, enrollment_locked_by_payment, enrollment_update_failed
batch_not_found, batch_not_assigned, batch_not_enrolled, batch_create_failed, batch_fetch_failed, batch_update_failed, batch_delete_failed, lecture_not_found, lecture_ownership_denied, lecture_create_failed, lecture_fetch_failed, lecture_update_failed, lecture_delete_failed
attendance_closed, attendance_rate_limited, attendance_mark_failed, attendance_fetch_failed, attendance_toggle_failed
fee_not_found, no_pending_fees, payment_not_found, payment_user_deleted, payment_exceeds_balance, fees_exceed_total, fees_below_paid, payment_create_failed, payment_fetch_failed, payment_update_failed, fee_update_failed
test_not_found, test_invalid_status, test_invalid_start_time, test_start_time_past, test_timestamp_missing, test_not_started, test_time_over, test_not_in_progress, test_create_failed, test_fetch_failed, test_update_failed, test_delete_failed, question_not_found, question_create_failed, question_fetch_failed, question_update_failed, question_delete_failed, submission_not_found, submission_already_finalized, duplicate_submission, submission_save_failed, submission_submit_failed, submission_fetch_failed
college_fetch_failed, ai_response_failed, enquiry_already_exists, enquiry_create_failed, enquiry_fetch_failed, lead_create_failed, lead_fetch_failed
```

### Detailed endpoint documentation

The endpoint index below links to the corresponding module document. They are
starting references; coverage varies by module, and some docs or Swagger
annotations are incomplete or stale. Verify request fields, validation,
success/error responses, and statuses against the current route/controller
before relying on any detail.

## Mounted API endpoint index

The index lists the active router methods mounted by `src/server.ts`, not
commented-out routes, methods, or unmounted legacy code. For every protected
route, `super_admin` is also admitted by the global bypass in
`authorizeRoles()`. Any additional ownership/self-access rules are described in
the detailed module docs and must be checked in the controller.

### Attendance — [docs/attendanceRoutes.md](./docs/attendanceRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/lectures/:lecture_id/attendance` | Read lecture attendance | Bearer: admin, professor |
| PUT | `/api/v3/lectures/:lecture_id/toggle-attendance` | Toggle lecture attendance | Bearer: admin, professor |
| POST | `/api/v3/student/mark-attendance` | Mark student attendance | Bearer: admin, student, professor |
| GET | `/api/v3/student/batches` | List a student's batches | Bearer: admin, student, professor |
| GET | `/api/v3/student/batchAttendance` | Read attendance for a batch/student | Bearer: admin, student, professor |

### Branches — [docs/branchRoutes.md](./docs/branchRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/admin/branches/:branch_id` | Read branch by ID | Public |
| GET | `/api/v3/admin/branches` | List branches | Public |
| POST | `/api/v3/admin/branches` | Create a branch | Bearer: admin |
| DELETE | `/api/v3/admin/branches/:branch_id` | Delete a branch | Bearer: admin |
| PUT | `/api/v3/admin/branches/:branch_id` | Update a branch | Bearer: admin |

### Course packages and academic administration — [docs/coursePackageRoutes.md](./docs/coursePackageRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/admin/packages/:package_id` | Read package by ID | Public |
| GET | `/api/v3/admin/packages` | List packages; optional `type=alternative` | Public |
| GET | `/api/v3/admin/package-users` | List users enrolled in a package | Bearer: admin |
| GET | `/api/v3/admin/student-packages/:student_id` | Read packages for a student | Bearer: admin, professor, student (self-only for student) |
| POST | `/api/v3/admin/packages` | Create a package | Bearer: admin |
| DELETE | `/api/v3/admin/packages/:package_id` | Delete a package | Bearer: admin |
| PUT | `/api/v3/admin/packages` | Update a package | Bearer: admin |
| GET | `/api/v3/admin/professors` | List professors | Bearer: admin |
| GET | `/api/v3/admin/batches` | List batches | Bearer: admin |
| GET | `/api/v3/admin/batchDetails/:batch_id` | Read batch roster/details | Bearer: admin |

### Authentication and password management — [docs/loginRoutes.md](./docs/loginRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| POST | `/api/v3/auth/login-user` | Authenticate and issue JWT | Public |
| POST | `/api/v3/auth/login-status/:user_id` | Check stored login status | Public |
| POST | `/api/v3/auth/send-otp/:user_email` | Request password-reset OTP | Public |
| POST | `/api/v3/auth/verify-otp/:user_email/:otp_code` | Verify OTP | Public |
| POST | `/api/v3/auth/reset-password` | Reset password using query parameters | Public |

### College prediction — [docs/mhai_routes.md](./docs/mhai_routes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| POST | `/api/v3/predict-colleges-by-score` | Predict colleges by exam score | Bearer: admin |
| POST | `/api/v3/predict-colleges-by-location` | Find colleges by location | Bearer: admin |

### Enquiries, leads, and predictions — [docs/miscellaneousRoutes.md](./docs/miscellaneousRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| POST | `/api/v3/qna` | Submit career Q&A enquiry | Public |
| GET | `/api/v3/admin/qna-enquiries` | List Q&A enquiries | Bearer: admin |
| POST | `/api/v3/contact-enquiries` | Submit contact enquiry | Public |
| GET | `/api/v3/admin/contact-enquiries` | List contact enquiries | Bearer: admin |
| POST | `/api/v3/branch-predictor` | Submit branch-prediction enquiry | Public |
| GET | `/api/v3/admin/branch-enquiries` | List branch enquiries | Bearer: admin |
| POST | `/api/v3/leads` | Create a lead | Public |
| GET | `/api/v3/leads` | List leads | Bearer: admin |
| POST | `/api/v3/facebook-enquiries` | Submit Facebook enquiry | Public |
| GET | `/api/v3/admin/facebook-enquiries` | List Facebook enquiries | Bearer: admin |

### Payments and fees — [docs/paymentRoutes.md](./docs/paymentRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/admin/payments/:payment_id` | Read payment by ID | Bearer: admin |
| GET | `/api/v3/admin/payments` | List payments by date range | Bearer: admin |
| GET | `/api/v3/admin/student-payments/:user_id` | Read a student's payments | Bearer: admin, student (self-only for student) |
| POST | `/api/v3/admin/payments` | Create payment | Bearer: admin |
| PUT | `/api/v3/admin/payments` | Update payment | Bearer: admin |
| GET | `/api/v3/student/payments` | Read student fee/payment summary | Bearer: admin, student |
| PUT | `/api/v3/admin/student-fees` | Update student fees | Bearer: admin |

### Product sample — [docs/productRoutes.md](./docs/productRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/api/products/` | Return static sample products | Public |

### Professor, batch, and lecture management — [docs/professorRoutes.md](./docs/professorRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/professor/subjects` | List a professor's subjects | Bearer: admin, professor |
| GET | `/api/v3/professor/lectures` | List professor lectures | Bearer: admin, professor |
| GET | `/api/v3/professor/batchLectures` | List lectures for a batch | Bearer: admin, professor |
| PUT | `/api/v3/professor/lectures` | Update lecture attendance state | Bearer: admin, professor |
| POST | `/api/v3/professor/lectures` | Create a lecture | Bearer: admin, professor |
| DELETE | `/api/v3/professor/lectures/:lecture_id` | Delete a lecture | Bearer: admin, professor |
| GET | `/api/v3/professor/batches` | List professor batches | Bearer: admin, professor |
| POST | `/api/v3/professor/batches` | Create a batch | Bearer: admin |
| PUT | `/api/v3/professor/batches` | Update batch assignments | Bearer: admin |
| DELETE | `/api/v3/professor/batches` | Delete a batch | Bearer: admin |

### Roles — [docs/roleRoutes.md](./docs/roleRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/auth/roles/:role_id` | Read role by ID | Public |
| GET | `/api/v3/auth/roles` | List roles | Public |

### Student details — [docs/studentDetailsRoutes.md](./docs/studentDetailsRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/student-details/:student_id` | Read student details | Bearer: admin, student, professor (student self-only) |
| GET | `/api/v3/student-details` | List student details | Bearer: admin, professor |
| POST | `/api/v3/student-details` | Create student details | Public |
| DELETE | `/api/v3/student-details/:student_id` | Delete student details | Bearer: admin |
| PUT | `/api/v3/student-details` | Update student details | Bearer: admin, student (self-only) |

### Subjects and enrollment — [docs/subjectRoutes.md](./docs/subjectRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/admin/subjects/:subject_id` | Read subject by ID | Public |
| GET | `/api/v3/admin/subjects` | List subjects | Public |
| GET | `/api/v3/admin/subject-users` | List users enrolled in a subject | Bearer: admin |
| GET | `/api/v3/admin/student-subjects/:student_id` | Read a student's subjects | Bearer: admin, student |
| POST | `/api/v3/admin/subjects` | Create a subject | Bearer: admin |
| PUT | `/api/v3/admin/subject-package` | Update student subject/package enrollment | Bearer: admin |
| DELETE | `/api/v3/admin/subjects/:subject_id` | Delete a subject | Bearer: admin |
| PUT | `/api/v3/admin/subjects` | Update a subject | Bearer: admin |

### Tests, questions, and submissions — [docs/testRoutes.md](./docs/testRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/subject/tests` | List tests for a subject | Bearer: admin, professor, student |
| GET | `/api/v3/professor/tests` | List tests by professor | Bearer: admin, professor |
| GET | `/api/v3/professor/test/status/:test_id` | Read test status | Bearer: admin, professor, student |
| POST | `/api/v3/professor/test` | Create a test | Bearer: admin, professor |
| PUT | `/api/v3/professor/test/:test_id` | Update a test | Bearer: admin, professor |
| PUT | `/api/v3/professor/test/start/:test_id` | Start a test | Bearer: admin, professor |
| PUT | `/api/v3/professor/test/end/:test_id` | End a test | Bearer: admin, professor |
| DELETE | `/api/v3/professor/tests/:test_id` | Delete a test | Bearer: admin, professor |
| GET | `/api/v3/test/:test_id/questions` | Read test questions/options | Bearer: admin, professor, student |
| POST | `/api/v3/test/questions` | Create question/options | Bearer: admin, professor |
| PUT | `/api/v3/test/questions/:question_id` | Update question/options | Bearer: admin, professor |
| DELETE | `/api/v3/test/questions/:question_id` | Delete a question | Bearer: admin, professor |
| GET | `/api/v3/test/:test_id/submissions` | List test submissions | Bearer: admin, professor |
| POST | `/api/v3/test/save` | Save a test submission | Bearer: admin, professor, student |
| POST | `/api/v3/test/submit/:test_submission_id` | Finalize a submission | Bearer: admin, professor, student |
| GET | `/api/v3/test/score` | Read submission score | Bearer: admin, professor, student |

### Users and registration — [docs/userRoutes.md](./docs/userRoutes.md)

| Method | Complete path | Purpose | Authentication / role |
|---|---|---|---|
| GET | `/api/v3/auth/users/:user_id` | Read a user profile | Bearer: admin, professor, student (student self-only) |
| GET | `/api/v3/auth/users` | List users | Bearer: admin |
| POST | `/api/v3/auth/users` | Create non-super-admin user | Bearer: admin |
| POST | `/api/v3/auth/users/student` | Register student user | Public |
| POST | `/api/v3/auth/users/students` | Register user and student profile | Public |
| DELETE | `/api/v3/auth/users/:user_id` | Delete a user | Bearer: super_admin only |
| PUT | `/api/v3/auth/users` | Update a user | Bearer: admin |

The index contains 93 active API endpoints across 14 mounted route modules.
`predictRoutes.ts` contains two unmounted legacy handlers and is deliberately
excluded. The `/` health response and `/docs` Swagger UI are not API-router
endpoints.

## Backend development conventions

1. **Inspect before editing.** Read the endpoint in `src/routes/`, its
   controller(s), every attached middleware/helper, its module doc in `docs/`,
   and its mount in `src/server.ts`. Check whether the route is active. Preserve
   the HTTP method, URL, existing success shape, and business rules unless the
   task explicitly requires a change.
2. **Routes and controllers.** Add endpoints to the appropriate existing route
   module and controller. Route files wire path/query/body values to controller
   functions. Keep authorization in backend middleware and ownership checks in
   the handler where the current pattern does so; never rely on frontend UI
   visibility for access control.
3. **Validation.** Existing validation is primarily explicit controller/route
   checks. TypeScript types in `src/models/` are not runtime validation.
   Validate untrusted params, query values, and body fields before using them;
   follow the existing error-code/status patterns. Do not add a validation
   dependency without a requirement.
4. **Responses and errors.** Use `successJson()`/`errorJson()` from
   `src/utils/common_funcs.ts`; add new error identifiers centrally in
   `ERROR_CODES` in `src/utils/consts.ts`. Keep codes unique, lowercase
   `snake_case`, and semantically consistent. Use `STATUS_CODES` or the
   established literal status for the actual failure. Never send a success
   response after a failed operation; do not return raw exceptions, Prisma
   messages, stack traces, SQL, JWT internals, or filesystem paths.
5. **Async/Prisma.** Follow the controller's current `try/catch` convention
   and return after sending an error response. Reuse the shared `prismaClient`;
   use a Prisma transaction when multiple dependent writes must remain atomic,
   following nearby code. Handle expected Prisma known errors narrowly and
   map unexpected failures to a safe generic response. Do not create a client
   per request or call `$disconnect()` after each request.
6. **Sensitive flows.** Trace the complete password, OTP, JWT, payment, and
   student-ownership flow before changing any part. Do not change an ambiguous
   business rule by guesswork; leave it unchanged and report what needs a
   product decision.
7. **Documentation.** Update the relevant `docs/*.md` module file whenever an
   endpoint contract changes. Document actual active method/path, role and
   ownership rules, parameters/body validation, success shape, status/error
   cases, and any known limitation. Keep the endpoint index in this file in
   sync. Swagger annotations are not authoritative when they disagree with
   route mounting.
8. **Database safety.** Never change the Prisma schema, generate/apply
   migrations, reset the database, or run destructive SQL without explicit
   authorization. Review migration impact and keep schema/migration changes
   separate from unrelated API work.
9. **Verification.** Run the narrowest applicable build/type check when
   authorized. Do not claim endpoint behavior or database connectivity was
   tested unless it was actually exercised. `npm test` currently is only a
   failing placeholder, not a test suite.

## Security rules and verified caveats

- Never expose secrets or environment-variable values in code, documentation,
  API responses, command output, or commits.
- Never return raw exceptions or database errors to clients.
- Never bypass authentication/authorization or weaken an existing role/owner
  restriction.
- **Only `super_admin` may delete a User.** The active user deletion route is
  `DELETE /api/v3/auth/users/:user_id`, protected by `authMiddleware` followed
  by `authorizeRoles()` with no other allowed role. The middleware's explicit
  `super_admin` bypass is the only authorized access. Regular admin and other
  authenticated roles receive 403; missing/invalid credentials receive 401.
  Keep this enforced server-side. Deleting a `StudentDetail` is a different
  endpoint and does not authorize deleting a `User`.
- Never trust a frontend-supplied user/student/professor ID: verify role,
  ownership, and the ID namespace (`User.id` versus `StudentDetail.id`) in the
  route/controller.
- Passwords are hashed with bcrypt and `SALT = 10`; login compares hashes.
  Never log or return a password or password hash.
- The password-reset routes are public. The current reset handler takes
  `email_address` and `password` from query parameters and does not require a
  verified OTP. OTP generation is four numeric digits using `Math.random()`;
  an expiration date is computed but not persisted/enforced by verification.
  Do not treat OTP verification as a reset prerequisite unless the full flow
  is intentionally redesigned and approved.
- JWT claims contain `user_id` and `role_name`. Authorization uses the token
  role claim; role changes are not reloaded from the database on every request.
  There is no logout/revocation endpoint. Do not promise immediate token
  revocation.
- No general request rate-limiting middleware is mounted. Attendance has a
  specific two-minute business rule. Do not imply other public endpoints are
  rate-limited by the application.
- Test routes permit student access to some test status/question/listing
  handlers without checking enrollment; `docs/testRoutes.md` identifies this
  policy concern. Do not invent an enrollment rule; obtain product/security
  direction before changing the behavior.
- No file upload route or multipart parser is mounted. If one is added, inspect
  content type, size limits, storage, authorization, and cleanup.
- Do not run destructive database commands or migrations without explicit
  approval.

## Documentation discrepancies and unverified items

The following are verified mismatches or limits observed while authoring this
guide. They are listed so agents do not accidentally treat stale documentation
as implementation; this task does not modify application code or existing
documentation.

- `README.md` shows `PORT=3000` in its sample, while `src/server.ts` defaults to
  port `8000`. The environment can override it.
- The README `HOST_URLS` sample includes trailing slashes, but the CORS code
  only strips a trailing slash from the incoming origin, not from configured
  entries.
- `docs/README.md` lists the legacy `predictRoutes.ts` module in its route
  matrix; the same docs identify it as unmounted. Only `mhai_routes.ts` is
  mounted for those prediction operations.
- Some Swagger annotations do not match active paths: attendance includes a
  stale `/api/v3/student/attendance` annotation while the mounted handler is
  `/api/v3/student/batches`; the branch update annotation omits `:branch_id`;
  subject annotations use `/api/v3/student-details/subjects` while routes are
  mounted under `/api/v3/admin`; user Swagger path keys omit the leading `/`;
  and product Swagger uses `/example` while the active route is
  `/api/v3/api/products/`.
- `docs/userRoutes.md` says the basic student registration returns a full User
  object (and mentions its password hash), but `createStudent` actually
  returns the new user ID in the `result` field.
- The login token lifetime and public login-status calculation use the same
  `86400` constant with different units (seconds for JWT, minutes for status).
  See [docs/loginRoutes.md](./docs/loginRoutes.md) and the implementation
  before changing session behavior.
- `docs/testRoutes.md` describes unresolved student eligibility policy.
  Current behavior should not be changed without clarifying that policy.
- The Prisma schema targets PostgreSQL and 31 migration directories are
  checked in. This guide did not inspect the deployment database's migration
  table or verify that any migration has been applied.
- Actual database connectivity was not verified. The optional connection
  probe in `src/utils/database.ts` is commented out.
- No database credentials or local environment values were inspected or
  included here. Finding no tracked `.env`/key-named files does not prove that
  all repository content is free of secrets.
- No build, tests, Prisma validation, endpoint requests, or database
  connectivity checks were run as part of authoring this file.

When a discrepancy affects an integration, inspect the implementation and
confirm the intended contract with the owner before changing behavior.
