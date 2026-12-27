# Online Examination, Questions & MCQ Submission Lifecycle API Documentation

- **Route Source**: [src/routes/testRoutes.ts](../src/routes/testRoutes.ts)
- **Controller Source**: [src/controllers/testController.ts](../src/controllers/testController.ts)
- **Mount Point**: `/api/v3/` in [src/server.ts](../src/server.ts)
- **Primary Database Models**: `Test`, `TestQuestion`, `QuestionOption`, `TestSubmission`, `TestSubmissionAnswer`, `Subject`, `User`
- **Cache Layer**: Redis (`redisClient`) for instant high-concurrency test status validation.

---

## 🎯 Overview & Examination Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Scheduled: Professor Creates Test (POST /professor/test)
    Scheduled --> InProgress: Start Test (PUT /professor/test/start/:test_id)
    state InProgress {
        [*] --> RedisCached: Set test_status in Redis (TTL = total_time * 60s)
        RedisCached --> SavingAnswers: Student answers questions (POST /test/save)
    }
    InProgress --> Completed: Professor Ends (PUT /professor/test/end/:test_id) OR Timer Expires (getTestStatus)
    InProgress --> FinalGrading: Student Finalizes Submission (POST /test/submit/:test_submission_id)
    FinalGrading --> Completed: Score computed via Set matching & locked
```

---

## 🔐 Access Control Matrix

| Action / Route | HTTP Method | Path | Allowed Roles |
|---|---|---|---|
| Get Subject Tests | `GET` | `/api/v3/subject/tests` | `admin`, `professor`, `student`, `super_admin` |
| Get Professor Created Tests | `GET` | `/api/v3/professor/tests` | `admin`, `professor`, `super_admin` |
| Get Real-Time Test Status | `GET` | `/api/v3/professor/test/status/:test_id` | `admin`, `professor`, `student`, `super_admin` |
| Create Test | `POST` | `/api/v3/professor/test` | `admin`, `professor`, `super_admin` |
| Update Test Config | `PUT` | `/api/v3/professor/test/:test_id` | `admin`, `professor`, `super_admin` |
| Start Test | `PUT` | `/api/v3/professor/test/start/:test_id` | `admin`, `professor`, `super_admin` |
| End Test (Force Complete) | `PUT` | `/api/v3/professor/test/end/:test_id` | `admin`, `professor`, `super_admin` |
| Delete Test | `DELETE` | `/api/v3/professor/tests/:test_id` | `admin`, `professor`, `super_admin` |
| Get Test Questions & Options | `GET` | `/api/v3/test/:test_id/questions` | `admin`, `professor`, `student`, `super_admin` |
| Create Question with Options | `POST` | `/api/v3/test/questions` | `admin`, `professor`, `super_admin` |
| Update Question & Options | `PUT` | `/api/v3/test/questions/:question_id` | `admin`, `professor`, `super_admin` |
| Delete Question | `DELETE` | `/api/v3/test/questions/:question_id` | `admin`, `professor`, `super_admin` |
| Get All Student Submissions | `GET` | `/api/v3/test/:test_id/submissions` | `admin`, `professor`, `super_admin` |
| Save Student Answers (Live) | `POST` | `/api/v3/test/save` | `admin`, `professor`, `student`, `super_admin` |
| Finalize & Submit Test | `POST` | `/api/v3/test/submit/:test_submission_id` | `admin`, `professor`, `student`, `super_admin` |
| Get Student Score | `GET` | `/api/v3/test/score` | `admin`, `professor`, `student`, `super_admin` |

Professors are restricted to tests they created when listing tests, reading status/questions/submissions, or mutating tests and questions. Students are restricted to their own submissions and scores, but the current implementation does not check subject enrollment before exposing non-scheduled test listings, test status, or question text/options; see the audit limitations.

---

## 📡 Endpoint Specifications

### 1. Get Subject Tests (`GET /subject/tests`)
Returns all tests for a subject that are NOT `Scheduled`. Includes submission data for the requested user; student requests are always scoped to the authenticated student.

- **Query Parameters**: `subject_id` (required); `user_id` is required for admin/professor callers and ignored for students, whose authenticated user ID is used.

#### Prisma Select Clause
```typescript
prismaClient.test.findMany({
  where: { subject_id, test_status: { not: TestStatus.Scheduled } },
  select: {
    id, title, test_status, test_timestamp, total_time,
    testSubmissions: {
      where: { user_id },
      select: { score: true, is_submitted: true }
    }
  }
})
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Test fetched Succesfully!",
  "result": [
    {
      "id": "890e3845-f09b-4328-89c0-ec7b4f590011",
      "title": "Data Structures Midterm 2026",
      "test_status": "InProgress",
      "test_timestamp": "2026-04-10T10:00:00.000Z",
      "total_time": 45,
      "testSubmissions": [
        {
          "score": "0.00",
          "is_submitted": false
        }
      ]
    }
  ]
}
```

---

### 2. Get Professor Tests (`GET /professor/tests`)
Returns **full `Test` model** (all fields) for a professor. No nested relations.

- **Query Parameters**: `professor_id` (required).

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Test fetched Succesfully!",
  "result": [
    {
      "id": "890e3845-f09b-4328-89c0-ec7b4f590011",
      "user_id": "f5127025-a128-4f27-a066-70e0f31be4db",
      "subject_id": "3d9c9099-b131-419b-a36c-9418e5e8e811",
      "title": "Data Structures Midterm 2026",
      "test_status": "Scheduled",
      "test_timestamp": "2026-04-10T10:00:00.000Z",
      "total_time": 45,
      "created_at": "2026-04-01T09:00:00.000Z",
      "updated_at": null
    }
  ]
}
```

---

### 3. Create a Test (`POST /professor/test`)
Professor ID is extracted from JWT `req.user.user_id` (passed as `professorId`). Returns the new test `id`.

- **Request Body**:
```json
{
  "title": "Data Structures Midterm Examination 2026",
  "subject_id": "3d9c9099-b131-419b-a36c-9418e5e8e811",
  "start_time": "2026-04-10T10:00:00.000Z",
  "test_duration": 45
}
```
- **Response (201 Created)**: `{ "success": true, "message": "Test created Succesfully", "result": "890e3845-f09b-4328-89c0-ec7b4f590011" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "title and subject_id are required", "error": "missing_required_fields" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "Invalid start_time format", "error": "test_invalid_start_time" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "start_time cannot be in the past", "error": "test_start_time_past" }`
- **Error (500 Create Failure)**: `{ "success": false, "message": "Failed to create test", "error": "test_create_failed" }`

---

### 4. Update Test (`PUT /professor/test/:test_id`)
Partially updates test fields. All body fields are optional.

- **Request Body**:
```json
{
  "title": "Updated Midterm Title",
  "test_duration": 60,
  "start_time": "2026-04-12T10:00:00.000Z"
}
```
- **Response (200 OK)**: `{ "success": true, "message": "Test Updated Succesfully!", "result": 1 }`

---

### 5. Start a Test (`PUT /professor/test/start/:test_id`)
Sets `test_status = InProgress`, `test_timestamp = new Date()`, and caches in Redis with `EX = total_time * 60`.

- **Response (200 OK)**: `{ "success": true, "message": "Test Started Succesfully!", "result": 1 }`

---

### 6. End a Test (`PUT /professor/test/end/:test_id`)
Force-sets `test_status = Completed`.

- **Response (200 OK)**: `{ "success": true, "message": "Test Ended Succesfully!", "result": 1 }`

---

### 7. Delete a Test (`DELETE /professor/tests/:test_id`)
Cascades deletion of questions and options.

- **Response (200 OK)**: `{ "success": true, "message": "Test Deleted Succesfully!", "result": 1 }`

---

### 8. Get Real-Time Test Status (`GET /professor/test/status/:test_id`)
Queries Redis first; falls back to Prisma on cache miss. If timer expired, auto-transitions to `Completed`.

#### Prisma Select Clause (fallback)
```typescript
prismaClient.test.findUnique({
  where: { id: test_id },
  select: { test_status: true, test_timestamp: true, total_time: true }
})
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Test Status fetched successfully!",
  "result": "InProgress"
}
```
Values: `"Scheduled"` | `"InProgress"` | `"Completed"`

---

### 9. Get Questions for a Test (`GET /test/:test_id/questions`)
Strips `is_correct` from all options. Adds a computed `multiple_choice` boolean.

#### Prisma Select Clause
```typescript
prismaClient.testQuestion.findMany({
  where: { test_id: testId },
  select: {
    id, question_text, marks,
    options: { select: { id, option_text } },  // is_correct intentionally excluded
    _count: { select: { options: { where: { is_correct: true } } } }
  }
})
```
`multiple_choice = (_count.options > 1)`

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Quesion and Options fetched Succesfully!",
  "result": [
    {
      "id": "e09a3451-1eb8-490d-95cf-94578b8849b2",
      "question_text": "What is the worst-case time complexity of QuickSort?",
      "marks": 2,
      "multiple_choice": false,
      "options": [
        { "id": "11111111-1111-1111-1111-111111111111", "option_text": "O(N log N)" },
        { "id": "22222222-2222-2222-2222-222222222222", "option_text": "O(N^2)" },
        { "id": "33333333-3333-3333-3333-333333333333", "option_text": "O(N)" }
      ]
    }
  ]
}
```

---

### 10. Create Question with Options (`POST /test/questions`)
Creates `TestQuestion` with nested `QuestionOption` records using `createMany`. Returns `question.id` (from `select: { id: true }`).

- **Request Body**:
```json
{
  "test_id": "890e3845-f09b-4328-89c0-ec7b4f590011",
  "question_text": "What is the worst-case time complexity of QuickSort?",
  "question_marks": "2",
  "options": [
    { "option_text": "O(N log N)", "is_correct": false },
    { "option_text": "O(N^2)", "is_correct": true },
    { "option_text": "O(N)", "is_correct": false }
  ]
}
```
- **Response (201 Created)**: `{ "success": true, "message": "Question and Its Options Created Succesfully!", "result": "question_uuid" }`

---

### 11. Update Question (`PUT /test/questions/:question_id`)
If `options` array is sent: deletes all existing options and recreates them. If `options` is empty/absent: only updates `question_text`/`marks`.

- **Response (200 OK)**: `{ "success": true, "message": "Question updated successfully!", "result": 1 }`

---

### 12. Delete Question (`DELETE /test/questions/:question_id`)
Cascades deletion of related options.

- **Response (200 OK)**: `{ "success": true, "message": "Question and Related options deleted Succesfully!", "result": null }`

---

### 13. Get All Submissions for a Test (`GET /test/:test_id/submissions`)

#### Prisma Select Clause
```typescript
prismaClient.testSubmission.findMany({
  where: { test_id: testId },
  select: {
    id, user_id, score,
    user: { select: { full_name: true } }
  }
})
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Test Submission Found Succesfully!",
  "result": [
    {
      "id": "ts-uuid-001",
      "user_id": "8488e001-c887-4eb7-86c0-7612d9198642",
      "score": "18.00",
      "user": {
        "full_name": "Rohan Sharma"
      }
    }
  ]
}
```

---

### 14. Live Save Student Submissions (`POST /test/save`)
Validates test is `InProgress` and within time window. Upserts answers via delete + createMany transaction.

- **Request Body**:
```json
{
  "test_id": "890e3845-f09b-4328-89c0-ec7b4f590011",
  "user_id": "8488e001-c887-4eb7-86c0-7612d9198642",
  "answer": [
    {
      "question_id": "e09a3451-1eb8-490d-95cf-94578b8849b2",
      "selected_option_id": "22222222-2222-2222-2222-222222222222"
    }
  ]
}
```
- **Response (200 OK)**: `{ "success": true, "message": "Test Submission Saved Succesfully!", "result": "test_submission_uuid" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "test_id, user_id, and answer array are required", "error": "missing_required_fields" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "Test start timestamp is missing", "error": "test_timestamp_missing" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "Test has not started yet", "error": "test_not_started" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "Test has ended; time is over", "error": "test_time_over" }`
- **Error (400 Bad Request)**: `{ "success": false, "message": "Test is not in progress", "error": "test_not_in_progress" }`
- **Error (404 Not Found)**: `{ "success": false, "message": "Test not found for the given test_id", "error": "test_not_found" }`
- **Error (409 Conflict)**: `{ "success": false, "message": "Multiple submissions found for this user and test", "error": "duplicate_submission" }`
- **Error (409 Conflict)**: `{ "success": false, "message": "Submission has already been finalized", "error": "submission_already_finalized" }`
- **Error (500 Update Failure)**: `{ "success": false, "message": "Failed to save test submission", "error": "submission_save_failed" }`

---

### 15. Finalize & Submit Test (`POST /test/submit/:test_submission_id`)
Locks submission, computes score via Set equality, and sets `is_submitted = true`.

- **Response (200 OK)**: `{ "success": true, "message": "Test Submission Ended Succesfully!", "result": 1 }`
- **Error (404 Select Failure)**: `{ "success": false, "message": "Test submission not found", "error": "submission_not_found" }`
- **Error (500 Update Failure)**: `{ "success": false, "message": "Failed to finalize test submission", "error": "submission_submit_failed" }`

---

### 16. Get Score (`GET /test/score`)
- **Query Parameters**: `test_submission_id` (required), `user_id` (required for student role validation).

#### Prisma Select Clause
```typescript
prismaClient.testSubmission.findUnique({
  where: { id: test_submission_id },
  select: { score: true }
})
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Score calculated Succesfully!",
  "result": "18.00"
}
```
- **Error (400 Bad Request)**: `{ "success": false, "message": "test_submission_id query parameter is required", "error": "missing_required_fields" }`
- **Error (403 Forbidden)**: `{ "success": false, "message": "Forbidden: Students can only view their own scores", "error": "forbidden" }`
- **Error (404 Not Found)**: `{ "success": false, "message": "Test submission not found", "error": "submission_not_found" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to fetch user score", "error": "submission_fetch_failed" }`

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

### `GET /api/v3/subject/tests`

- **Auth**: Protected
- **Query Parameters**: `subject_id` is required. `user_id` is required for admin/professor callers; student callers are scoped to their authenticated user ID and may omit it.

| HTTP | message | error |
|---|---|---|
| 400 | subject_id and user_id query parameters are required (user_id required for admin/professor callers) | `missing_required_fields` |
| 404 | No tests found for the given subject_id | `test_not_found` |
| 500 | Failed to fetch subject tests | `test_fetch_failed` |

### `GET /api/v3/professor/tests`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | professor_id query parameter is required | `missing_required_fields` |
| 403 | Forbidden: you are not allowed to access another professor's tests | `forbidden` |
| 404 | No tests found for the given professor_id | `test_not_found` |
| 500 | Failed to fetch tests | `test_fetch_failed` |

### `GET /api/v3/professor/test/status/:test_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required | `missing_required_fields` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 404 | Test not found | `test_not_found` |
| 500 | Failed to fetch test status | `test_fetch_failed` |

### `POST /api/v3/professor/test`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | title and subject_id are required | `missing_required_fields` |
| 400 | Invalid start_time format | `test_invalid_start_time` |
| 400 | start_time cannot be in the past | `test_start_time_past` |
| 500 | Failed to create test | `test_create_failed` |

### `PUT /api/v3/professor/test/:test_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required | `missing_required_fields` |
| 400 | Invalid start_time format | `test_invalid_start_time` |
| 400 | Invalid test_status. Must be one of: Scheduled, InProgress, Completed | `test_invalid_status` |
| 400 | start_time cannot be in the past | `test_start_time_past` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 404 | Test not found | `test_not_found` |
| 500 | Failed to update test | `test_update_failed` |

### `PUT /api/v3/professor/test/start/:test_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required | `missing_required_fields` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 404 | Test not found | `test_not_found` |
| 500 | Failed to start test | `test_update_failed` |

### `PUT /api/v3/professor/test/end/:test_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required | `missing_required_fields` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 404 | Test not found | `test_not_found` |
| 500 | Failed to end test | `test_update_failed` |

### `DELETE /api/v3/professor/tests/:test_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required | `missing_required_fields` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 404 | Test not found | `test_not_found` |
| 500 | Failed to delete test | `test_delete_failed` |

### `GET /api/v3/test/:test_id/questions`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required | `missing_required_fields` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 404 | No questions found for the given test_id | `question_not_found` |
| 500 | Failed to fetch test questions | `question_fetch_failed` |

### `POST /api/v3/test/questions`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 400 | test_id, question_text, and options array are required | `missing_required_fields` |
| 400 | options must contain option_text and boolean is_correct | `invalid_input` |
| 400 | question_marks must be a valid number | `invalid_input` |
| 500 | Failed to create question | `question_create_failed` |

### `PUT /api/v3/test/questions/:question_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 400 | options must be an array of valid option objects | `invalid_input` |
| 400 | question_marks must be a valid number | `invalid_input` |
| 400 | question_id is required | `missing_required_fields` |
| 404 | Question not found | `question_not_found` |
| 500 | Failed to update question | `question_update_failed` |

### `DELETE /api/v3/test/questions/:question_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 400 | question_id is required | `missing_required_fields` |
| 404 | Question not found | `question_not_found` |
| 500 | Failed to delete question | `question_delete_failed` |

### `GET /api/v3/test/:test_id/submissions`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id is required in URL params | `missing_required_fields` |
| 403 | Forbidden: test does not belong to you | `forbidden` |
| 500 | Failed to fetch test submissions | `submission_fetch_failed` |

### `POST /api/v3/test/save`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_id, user_id, and answer array are required | `missing_required_fields` |
| 403 | Forbidden: Students can only save their own submissions | `forbidden` |
| 400 | Test is not in progress | `test_not_in_progress` |
| 400 | Test has not started yet | `test_not_started` |
| 400 | Test has ended; time is over | `test_time_over` |
| 400 | Test start timestamp is missing | `test_timestamp_missing` |
| 404 | Test not found for the given test_id | `test_not_found` |
| 409 | Multiple submissions found for this user and test | `duplicate_submission` |
| 409 | Submission has already been finalized | `submission_already_finalized` |
| 500 | Failed to save test submission | `submission_save_failed` |

### `POST /api/v3/test/submit/:test_submission_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_submission_id is required | `missing_required_fields` |
| 403 | Forbidden: Students can only submit their own submissions | `forbidden` |
| 404 | Test submission not found | `submission_not_found` |
| 500 | Failed to finalize test submission | `submission_submit_failed` |

### `GET /api/v3/test/score`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | test_submission_id query parameter is required | `missing_required_fields` |
| 403 | Forbidden: Students can only view their own scores | `forbidden` |
| 404 | Test submission not found | `submission_not_found` |
| 500 | Failed to fetch user score | `submission_fetch_failed` |

## Access-control policy questions

The current implementation permits student callers to request any test status or question set by ID and does not verify enrollment before listing non-scheduled tests. Question responses omit correct-answer flags. Enrollment and release rules were not added because the intended student eligibility policy is not specified.
