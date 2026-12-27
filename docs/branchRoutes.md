# Branch Management API Documentation

- **Route Source**: [src/routes/branchRoutes.ts](../src/routes/branchRoutes.ts)
- **Controller Source**: [src/controllers/branchController.ts](../src/controllers/branchController.ts)
- **Mount Point**: `/api/v3/admin/branches` in [src/server.ts](../src/server.ts)
- **Primary Database Model**: `Branch`

---

## 🎯 Overview & Purpose

The Branch Management module manages educational branches/streams (such as *Computer Engineering*, *Mechanical Engineering*, *Information Technology*, etc.). Branches are linked to student records (`StudentDetail.branch_id`) to categorize academic tracks across JKB Education Group.

---

## 🗄 Prisma Schema Definition

```prisma
model Branch {
  id         String    @id @default(uuid()) @db.Uuid
  name       String
  created_at DateTime  @default(now()) @db.Timestamptz()
  updated_at DateTime? @updatedAt @db.Timestamptz()

  studentDetails StudentDetail[]
}
```

---

## 🔐 Access Control Matrix

| Endpoint | HTTP Method | Full Path | Auth Required | Allowed Roles |
|---|---|---|---|---|
| Get All Branches | `GET` | `/api/v3/admin/branches` | No (Public) | Anyone |
| Get Branch By ID | `GET` | `/api/v3/admin/branches/:branch_id` | No (Public) | Anyone |
| Create Branch | `POST` | `/api/v3/admin/branches` | Yes | `admin`, `super_admin` |
| Update Branch | `PUT` | `/api/v3/admin/branches/:branch_id` | Yes | `admin`, `super_admin` |
| Delete Branch | `DELETE` | `/api/v3/admin/branches/:branch_id` | Yes | `admin`, `super_admin` |

---

## 📡 Endpoint Specifications

### 1. Get All Branches (ID & Name)
Returns a list of all active branches with their unique IDs and names. Used across admin panels and registration dropdowns.

- **HTTP Method**: `GET`
- **Path**: `/api/v3/admin/branches`
- **Auth**: None (Public)
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Get Branches SuccessFul",
  "result": [
    {
      "id": "e3053702-cce7-4581-81fe-0a377034b791",
      "name": "Computer Science & Engineering"
    },
    {
      "id": "b9f91a56-8201-4be6-a197-2a447833a699",
      "name": "Mechanical Engineering"
    }
  ]
}
```

---

### 2. Get Branch by ID
Retrieves details for a single branch.

- **HTTP Method**: `GET`
- **Path**: `/api/v3/admin/branches/:branch_id`
- **Auth**: None (Public)
- **Path Parameters**:
  - `branch_id` (string, required): UUID of the branch.
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Get branch SuccessFull!",
  "result": {
    "id": "e3053702-cce7-4581-81fe-0a377034b791",
    "name": "Computer Science & Engineering"
  }
}
```
- **Error (404 Not Found)**:
```json
{
  "success": false,
  "message": "Branch not found",
  "error": "branch_not_found"
}
```
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to fetch branch", "error": "branch_fetch_failed" }`

---

### 3. Create a New Branch
Creates a new branch record.

- **HTTP Method**: `POST`
- **Path**: `/api/v3/admin/branches`
- **Auth**: Required (`admin`, `super_admin`)
- **Headers**: `Authorization: Bearer <jwt>`
- **Request Body**:
```json
{
  "name": "Artificial Intelligence & Data Science"
}
```
- **Response (201 Created)**:
```json
{
  "success": true,
  "message": "Branch Created successfully!",
  "result": "f12c98d0-6fb5-48b9-bb88-1fa9044db919"
}
```
- **Error (400 Bad Request)**:
```json
{
  "success": false,
  "message": "Branch name is required",
  "error": "missing_required_fields"
}
```
- **Error (500 Create Failure)**: `{ "success": false, "message": "Failed to create branch", "error": "branch_create_failed" }`

---

### 4. Update an Existing Branch
Modifies the name of an existing branch.

- **HTTP Method**: `PUT`
- **Path**: `/api/v3/admin/branches/:branch_id`
- **Auth**: Required (`admin`, `super_admin`)
- **Headers**: `Authorization: Bearer <jwt>`
- **Path Parameters**:
  - `branch_id` (string, required): UUID of the branch.
- **Request Body**:
```json
{
  "name": "AI & Machine Learning"
}
```
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Branch Updated Successfully",
  "result": 1
}
```
- **Error (400 Bad Request)**: `{ "success": false, "message": "Branch name is required", "error": "missing_required_fields" }`
- **Error (404 Not Found)**: `{ "success": false, "message": "Branch not found", "error": "branch_not_found" }`
- **Error (500 Update Failure)**: `{ "success": false, "message": "Failed to update branch", "error": "branch_update_failed" }`

---

### 5. Delete a Branch
Removes a branch by ID.

- **HTTP Method**: `DELETE`
- **Path**: `/api/v3/admin/branches/:branch_id`
- **Auth**: Required (`admin`, `super_admin`)
- **Headers**: `Authorization: Bearer <jwt>`
- **Path Parameters**:
  - `branch_id` (string, required): UUID of the branch.
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Branch Deleted Succesfully!",
  "result": 1
}
```
- **Error (404 Not Found)**: `{ "success": false, "message": "Branch not found", "error": "branch_not_found" }`
- **Error (500 Delete Failure)**: `{ "success": false, "message": "Failed to delete branch", "error": "branch_delete_failed" }`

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

### `GET /api/v3/admin/branches/:branch_id`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 404 | Branch not found | `branch_not_found` |
| 500 | Failed to fetch branch | `branch_fetch_failed` |

### `GET /api/v3/admin/branches`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 500 | Failed to fetch branches | `branch_fetch_failed` |

### `POST /api/v3/admin/branches`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | Branch name is required | `missing_required_fields` |
| 500 | Failed to create branch | `branch_create_failed` |

### `PUT /api/v3/admin/branches/:branch_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 400 | Branch name is required | `missing_required_fields` |
| 404 | Branch not found | `branch_not_found` |
| 500 | Failed to update branch | `branch_update_failed` |

### `DELETE /api/v3/admin/branches/:branch_id`

- **Auth**: Protected

| HTTP | message | error |
|---|---|---|
| 404 | Branch not found | `branch_not_found` |
| 500 | Failed to delete branch | `branch_delete_failed` |
