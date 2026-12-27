# Miscellaneous, AI Predictions & Lead Generation API Documentation

- **Route Source**: [src/routes/miscellaneousRoutes.ts](../src/routes/miscellaneousRoutes.ts)
- **Controller Source**: [src/controllers/miscellaneousController.ts](../src/controllers/miscellaneousController.ts)
- **Prompt Source**: [src/utils/prompts.ts](../src/utils/prompts.ts)
- **Mount Point**: `/api/v3` in [src/server.ts](../src/server.ts)
- **Primary Database Models**: `Qna`, `BranchEnquiry`, `ContactEnquiry`, `FacebookEnquiry`, `Lead`

---

## 🎯 Overview & AI Integration Architecture

This module manages public student counseling enquiries, social media lead capture, contact submissions, and Google **Gemini 2.5 Flash** AI career & engineering branch recommendation pipelines.

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant API as /api/v3/qna or /api/v3/branch-predictor
    participant DB as Prisma (Qna / BranchEnquiry)
    participant Gemini as Google Gemini 2.5 Flash API
    participant Email as Nodemailer (SMTP)

    Student->>API: POST questions, email, contact, name
    API->>DB: Check duplicate email or contact
    alt Duplicate Found
        API-->>Student: 409 Conflict (enquiry_already_exists)
    else New Entry
        API->>DB: Create enquiry record
        API->>Gemini: POST Prompt (User Q&A + carrerPrompt / branchPrompt)
        Note over API,Gemini: Automatic API Key rotation across GEMINI_API_KEYS
        Gemini-->>API: Generated AI Career Guidance Report
        opt Email Enabled
            API->>Email: Render Markdown to HTML & dispatch report
        end
        API-->>Student: 201 Success (Returns AI generated roadmap)
    end
```

---

## 🔐 Access Control Matrix

| Endpoint | HTTP Method | Full Path | Auth Required | Allowed Roles |
|---|---|---|---|---|
| Submit Q&A Career Assessment | `POST` | `/api/v3/qna` | No (Public) | Anyone |
| Get All Q&A Enquiries | `GET` | `/api/v3/admin/qna-enquiries` | Yes | `admin`, `super_admin` |
| Submit Contact Enquiry | `POST` | `/api/v3/contact-enquiries` | No (Public) | Anyone |
| Get Contact Enquiries | `GET` | `/api/v3/admin/contact-enquiries` | Yes | `admin`, `super_admin` |
| Submit Branch Predictor Q&A | `POST` | `/api/v3/branch-predictor` | No (Public) | Anyone |
| Get Branch Enquiries | `GET` | `/api/v3/admin/branch-enquiries` | Yes | `admin`, `super_admin` |
| Capture Marketing Lead | `POST` | `/api/v3/leads` | No (Public) | Anyone |
| Get All Captured Leads | `GET` | `/api/v3/leads` | Yes | `admin`, `super_admin` |
| Submit Facebook Enquiry | `POST` | `/api/v3/facebook-enquiries` | No (Public) | Anyone |
| Get Facebook Enquiries | `GET` | `/api/v3/admin/facebook-enquiries` | Yes | `admin`, `super_admin` |

---

## 📡 Endpoint Specifications

### 1. Submit Career Prediction Assessment (`/qna`)
Accepts the user's answers to career assessment questions, verifies email format, checks for duplicates in `Qna`, stores the submission, and queries Gemini 2.5 Flash.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/qna`
- **Auth**: None (Public)
- **Request Body (`QnaFormResponse`)**:
```json
{
  "name": "Aarav Sharma",
  "email": "aarav.sharma@gmail.com",
  "contact": "9820012345",
  "address": "Andheri West, Mumbai",
  "questions": {
    "q1": "I like solving algorithmic puzzles and building software",
    "q2": "Prefer office research and high compensation",
    "q3": "Interested in Artificial Intelligence in India"
  }
}
```

#### Evaluation & AI Flow
1. Validates email regex (`/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/`).
2. Checks if an enquiry with the same `email` or `contact` already exists in `Qna`. If so, rejects with HTTP `409 Conflict` (`"enquiry_already_exists"`).
3. Saves the record to `prismaClient.qna`.
4. Appends system prompt `carrerPrompt` from [src/utils/prompts.ts](../src/utils/prompts.ts).
5. Dispatches request to Gemini Flash endpoint with automatic retry across `GEMINI_API_KEYS`.
6. Returns the markdown response.

#### Response (201 Created)
```json
{
  "success": true,
  "message": "User Enquiry created successfully and Recieved Gemini Response!",
  "result": "### Best Career Option: AI/ML Engineering\n\n**Industry Overview in India:** ..."
}
```

---

### 2. Get Admin Q&A Enquiries (`/admin/qna-enquiries`)
Supports pagination via `limit` and `offset` query parameters.

- **HTTP Method**: `GET`
- **Path**: `/api/v3/admin/qna-enquiries`
- **Auth**: Required (`admin`, `super_admin`)
- **Query Parameters**:
  - `limit` (string, optional): Number of rows to take.
  - `offset` (string, optional): Number of rows to skip.
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Qna Fetched Successfully!",
  "result": [
    {
      "id": "27845341-9457-4bf7-a3a8-48b049d506ec",
      "full_name": "Aarav Sharma",
      "contact": "9820012345",
      "email": "aarav.sharma@gmail.com",
      "location": "Mumbai",
      "created_at": "2026-03-20T11:00:00.000Z"
    }
  ]
}
```

---

### 3. Engineering Branch Predictor (`/branch-predictor`)
Evaluates 12 specific dimensions (e.g. onsite vs office, single-track vs evolving, remote vs travel, money vs value-addition) and returns the best engineering stream.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/branch-predictor`
- **Auth**: None (Public)
- **Request Body (`BranchFormResponse`)**:
```json
{
  "name": "Neha Joshi",
  "email": "neha.j@gmail.com",
  "contact": "9820054321",
  "address": "Shivaji Nagar, Pune",
  "branch_qna": {
    "interest": "Hardware robotics and IoT circuits",
    "work_preference": "Onsite manufacturing lab"
  }
}
```
- **Response (201 Created)**: Returns AI generated branch recommendation based on `branchPrompt`.
- **Error Responses (shared across `/qna` & `/branch-predictor`)**:
  - `400 Bad Request`: `missing_required_fields` (`email and questions are required` / `email and branch_qna are required`), `invalid_email_format`
  - `409 Conflict`: `enquiry_already_exists`
  - `500 Internal Server Error`: `enquiry_create_failed`, `ai_response_failed`, `email_send_failed`

---

### 4. Lead Capture (`/leads`)
Captures marketing leads across social platforms (Instagram, LinkedIn, Facebook, Referral, Website).

- **HTTP Method**: `POST`
- **Path**: `/api/v3/leads`
- **Auth**: None (Public)
- **Request Body (`LeadReqBody`)**:
```json
{
  "name": "Karan Singhania",
  "email": "karan@singhania.com",
  "phone": "+91 9988776655",
  "socialUsername": "@karan_tech",
  "source": "instagram",
  "message": "Interested in Crash Course for MHT-CET 2026"
}
```
- **Response (201 Created)**: Returns created lead with generated cuid.
- **Error Responses**:
  - `400 Bad Request`: `missing_required_fields` (`Name is required`), `invalid_email_format`, `invalid_input` (`Source must be 100 characters or fewer`)
  - `500 Internal Server Error`: `lead_create_failed`, `lead_fetch_failed`

---

### 5. Contact & Facebook Enquiries
- `POST /api/v3/contact-enquiries` & `GET /api/v3/admin/contact-enquiries`
- `POST /api/v3/facebook-enquiries` & `GET /api/v3/admin/facebook-enquiries`
- Both support duplicate email/contact enforcement (`409 Conflict`, `"enquiry_already_exists"`) and paginated administrative viewing (`400 Bad Request`, `"invalid_pagination"` when `limit`/`offset` are not valid numbers; `500 Internal Server Error`, `"enquiry_fetch_failed"` on DB failure).

## Error codes returned by each endpoint

Every error from these routes uses the same body. The frontend should match on `error`.

```json
{
  "success": false,
  "message": "Human readable message",
  "error": "snake_case_code"
}
```

Protected routes also return these before the handler runs:

| HTTP | message | error |
|---|---|---|
| 401 | Authorization header is missing or invalid. Expected Bearer token | `auth_header_missing` |
| 401 | Unauthorized: Invalid or expired token | `invalid_token` |
| 401 | Unauthorized | `unauthorized` |
| 403 | Forbidden: Access denied | `forbidden` |

`super_admin` bypasses the role check. `forbidden` / "Forbidden: Access denied" is what the role middleware returns when the caller's role is not allowed on that route.

All requests can also receive global transport errors: malformed JSON (`400 invalid_json`), oversized request bodies (`413 request_entity_too_large`), denied CORS origins (`403 cors_origin_denied`), and unexpected failures (`500 internal_server_error`). Unmatched URLs return `404 route_not_found`. These use the same envelope; see [README.md](./README.md).

Handler-specific errors:

### `POST /api/v3/qna`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | Invalid email format | `invalid_email_format` |
| 400 | email and questions are required | `missing_required_fields` |
| 409 | An enquiry with this email or contact number already exists. Duplicate submissions are not allowed | `enquiry_already_exists` |
| 500 | Failed to process career prediction request | `ai_response_failed` |
| 500 | Failed to create Q&A enquiry | `enquiry_create_failed` |

### `GET /api/v3/admin/qna-enquiries`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | limit and offset must be valid numbers | `invalid_pagination` |
| 500 | Failed to fetch Q&A enquiries | `enquiry_fetch_failed` |

### `POST /api/v3/branch-predictor`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | email and branch_qna are required | `missing_required_fields` |
| 409 | A branch enquiry with this email or contact number already exists. Duplicate submissions are not allowed | `enquiry_already_exists` |
| 500 | Failed to process branch prediction request | `ai_response_failed` |
| 500 | Failed to create branch enquiry | `enquiry_create_failed` |

### `GET /api/v3/admin/branch-enquiries`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | limit and offset must be valid numbers | `invalid_pagination` |
| 500 | Failed to fetch branch enquiries | `enquiry_fetch_failed` |

### `POST /api/v3/contact-enquiries`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | contact is required | `missing_required_fields` |
| 409 | A contact enquiry with this email or contact number already exists | `enquiry_already_exists` |
| 500 | Failed to save contact enquiry | `enquiry_create_failed` |

### `GET /api/v3/admin/contact-enquiries`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | limit and offset must be valid numbers | `invalid_pagination` |
| 500 | Failed to fetch contact enquiries | `enquiry_fetch_failed` |

### `POST /api/v3/facebook-enquiries`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | contact and email are required | `missing_required_fields` |
| 409 | A Facebook enquiry with this email or contact number already exists | `enquiry_already_exists` |
| 500 | Failed to save Facebook enquiry | `enquiry_create_failed` |

### `GET /api/v3/admin/facebook-enquiries`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | limit and offset must be valid numbers | `invalid_pagination` |
| 500 | Failed to fetch Facebook enquiries | `enquiry_fetch_failed` |

### `POST /api/v3/leads`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 400 | Invalid email format | `invalid_email_format` |
| 400 | Source must be 100 characters or fewer | `invalid_input` |
| 400 | Name is required | `missing_required_fields` |
| 500 | Failed to capture lead | `lead_create_failed` |

### `GET /api/v3/leads`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 500 | Failed to fetch leads | `lead_fetch_failed` |
