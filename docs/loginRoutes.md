# Authentication & Password Management API Documentation

- **Route Source**: [src/routes/loginRoutes.ts](../src/routes/loginRoutes.ts)
- **Controller Source**: [src/controllers/loginController.ts](../src/controllers/loginController.ts) & [src/utils/send_email.ts](../src/utils/send_email.ts)
- **Mount Point**: `/api/v3/auth` in [src/server.ts](../src/server.ts)
- **Primary Database Models**: `User`, `UserRole`, `Role`, `StudentDetail`

---

## 🎯 Overview & Purpose

The Authentication module provides secure authentication, JWT token generation, user login session verification, Winston audit logging, and email-based multi-step OTP password resets.

---

## 🔐 Core Authentication Specifications

- **Password Hashing**: Bcrypt with Salt Rounds = `10` (`SALT = 10`).
- **JWT Token Payload**:
  ```typescript
  export interface TokenPayload {
    user_id: string;   // User UUID
    role_name: string; // 'student' | 'professor' | 'admin' | 'super_admin'
  }
  ```
- **Token Expiry**: `ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 60 * 24` (24 hours / 1440 minutes).
- **Timezone**: Indian Standard Time (`TZ_INDIA = 'Asia/Kolkata'`).
- **Audit Logging**: Successful logins trigger `USER_LOGIN_SUCCESS` in `logs/auth-YYYY-MM-DD.log`.

---

## 📡 Endpoint Specifications

### 1. User Login (`/login-user`)
Authenticates credentials, updates `User.lastlogin` with Indian timezone timestamp, logs audit event, and issues a signed JWT access token.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/auth/login-user`
- **Auth**: None (Public)
- **Request Body**:
```json
{
  "email": "student@jkb.edu",
  "password": "SecurePassword123"
}
```

#### Internal Logic
1. Queries `User` by unique `email`.
2. Validates password via `bcrypt.compare()`.
3. Resolves the user's role via `UserRole` and `Role`.
4. If the user has a linked `StudentDetail`, retrieves `studentDetail.id`.
5. Encodes `{ user_id, role_name }` into signed JWT access token.
6. Updates `User.lastlogin` with current IST timestamp (`toZonedTime(new Date(), 'Asia/Kolkata')`).
7. Logs `USER_LOGIN_SUCCESS` with user ID, email, role, and IP address.

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Login Successful",
  "full_name": "Aum Patel",
  "email": "student@jkb.edu",
  "user_id": "8488e001-c887-4eb7-86c0-7612d9198642",
  "role_id": "a11979b9-d2b3-46fa-a832-6bf797621c83",
  "user_detail_id": "90e0c034-7123-49aa-9ef1-5a0248bf9199",
  "role_name": "student",
  "expire_minutes": 86400,
  "current_timestamp": "2026-03-23T14:35:10+05:30",
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer"
}
```

#### Error Responses
- `400 Bad Request`: `{ "success": false, "message": "Email and password are required", "error": "missing_required_fields" }`
- `401 Unauthorized`: `{ "success": false, "message": "Invalid credentials", "error": "invalid_credentials" }`
- `404 Not Found`: `{ "success": false, "message": "User not found", "error": "user_not_found" }`
- `404 Not Found`: `{ "success": false, "message": "No role assigned to this user", "error": "user_role_not_found" }`
- `500 Server Error`: `{ "success": false, "message": "Failed to log in user", "error": "login_failed" }`

---

### 2. Check Login Status (`/login-status/:user_id`)
Checks if a user's session is still valid based on elapsed time since `lastlogin`. It compares elapsed minutes against `ACCESS_TOKEN_EXPIRE_MINUTES` (`86400`, or 60 days), while the login JWT's numeric `expiresIn` value is interpreted as seconds (24 hours); the two checks therefore do not expire at the same time.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/auth/login-status/:user_id`
- **Auth**: None
- **Path Parameters**: `user_id` (string, required): UUID of the user.
- **Response (200 OK - Active Session)**:
```json
{
  "success": true,
  "message": "User logged in!",
  "time_left": 86340
}
```
- **Error (401 Unauthorized - Expired Session)**:
```json
{
  "success": false,
  "message": "User logged out!",
  "error": "session_expired"
}
```
- **Error (404 Not Found)**: `{ "success": false, "message": "User not found or has never logged in", "error": "login_history_not_found" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to check login status", "error": "login_status_check_failed" }`

---

### 3. Send OTP Over Email (`/send-otp/:user_email`)
Generates a 4-digit numeric OTP, saves it to `User.otp_code`, and emails the user via Nodemailer. The implementation does not persist or enforce an OTP expiration time.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/auth/send-otp/:user_email`
- **Auth**: None
- **Path Parameters**: `user_email` (string, required): User email address.
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "OTP sent successfully!",
  "result": null
}
```
- **Error (400 Bad Request)**: `{ "success": false, "message": "Email address is required", "error": "missing_required_fields" }`
- **Error (404 Not Found)**: `{ "success": false, "message": "User not found", "error": "user_not_found" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to send OTP email", "error": "email_send_failed" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to generate or send OTP", "error": "otp_send_failed" }`

---

### 4. Verify OTP Code (`/verify-otp/:user_email/:otp_code`)
Validates the submitted OTP against `User.otp_code`.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/auth/verify-otp/:user_email/:otp_code`
- **Auth**: None
- **Path Parameters**:
  - `user_email` (string, required)
  - `otp_code` (string, required)
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "OTP verified successfully",
  "result": null
}
```
- **Error (404 Not Found - User Missing)**: `{ "success": false, "message": "User not found", "error": "user_not_found" }`
- **Error (404 Not Found - No OTP)**: `{ "success": false, "message": "No OTP found for this user. Please request a new OTP", "error": "otp_not_found" }`
- **Error (401 Unauthorized)**: `{ "success": false, "message": "Invalid OTP", "error": "invalid_otp" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to verify OTP", "error": "otp_verify_failed" }`

---

### 5. Reset Password (`/reset-password`)
Hashes the new password with bcrypt salt rounds = 10 and updates `User.password`.

> **Security limitation:** This public handler accepts only `email_address` and `password`; it does not require or verify the OTP from the separate verification endpoint. The existing behavior is documented rather than changed because adding a proof/credential requirement changes the reset contract.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/auth/reset-password`
- **Auth**: None
- **Query Parameters**:
  - `email_address` (string, required)
  - `password` (string, required)
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Password Reset Successfully!",
  "result": null
}
```
- **Error (400 Bad Request)**: `{ "success": false, "message": "email_address and password are required", "error": "missing_required_fields" }`
- **Error (404 Not Found)**: `{ "success": false, "message": "User not found", "error": "user_not_found" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to reset password", "error": "password_reset_failed" }`

## Error codes returned by each endpoint

Every error from these routes uses the same body. The frontend should match on `error`.

```json
{
  "success": false,
  "message": "Human readable message",
  "error": "snake_case_code"
}
```

All requests can also receive global transport errors: malformed JSON (`400 invalid_json`), oversized request bodies (`413 request_entity_too_large`), denied CORS origins (`403 cors_origin_denied`), and unexpected failures (`500 internal_server_error`). Unmatched URLs return `404 route_not_found`. These use the same envelope; see [README.md](./README.md).

Handler-specific errors:

### `POST /api/v3/auth/login-user`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | Email and password are required | `missing_required_fields` |
| 401 | Invalid credentials | `invalid_credentials` |
| 404 | User not found | `user_not_found` |
| 404 | No role assigned to this user | `user_role_not_found` |
| 500 | Failed to log in user | `login_failed` |

### `POST /api/v3/auth/login-status/:user_id`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 401 | User logged out! | `session_expired` |
| 404 | User not found or has never logged in | `login_history_not_found` |
| 500 | Failed to check login status | `login_status_check_failed` |

### `POST /api/v3/auth/send-otp/:user_email`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | Email address is required | `missing_required_fields` |
| 404 | User not found | `user_not_found` |
| 500 | Failed to send OTP email | `email_send_failed` |
| 500 | Failed to generate or send OTP | `otp_send_failed` |

### `POST /api/v3/auth/verify-otp/:user_email/:otp_code`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 401 | Invalid OTP | `invalid_otp` |
| 404 | No OTP found for this user. Please request a new OTP | `otp_not_found` |
| 404 | User not found | `user_not_found` |
| 500 | Failed to verify OTP | `otp_verify_failed` |

### `POST /api/v3/auth/reset-password`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | email_address and password are required | `missing_required_fields` |
| 404 | User not found | `user_not_found` |
| 500 | Failed to reset password | `password_reset_failed` |
