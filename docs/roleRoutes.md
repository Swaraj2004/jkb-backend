# Role Management API Documentation

- **Route Source**: [src/routes/roleRoutes.ts](../src/routes/roleRoutes.ts)
- **Controller Source**: [src/controllers/roleController.ts](../src/controllers/roleController.ts)
- **Mount Point**: `/api/v3/auth` in [src/server.ts](../src/server.ts)
- **Primary Database Models**: `Role`, `UserRole`

---

## 🎯 Overview & RBAC Foundations

The Role Management module manages the role definitions that power role-based access control (RBAC). Roles are mapped to users via the `UserRole` junction table.

```prisma
model Role {
  id         String    @id @default(uuid()) @db.Uuid
  name       Roles     @unique @default(student)
  created_at DateTime  @default(now()) @db.Timestamptz()
  updated_at DateTime? @updatedAt @db.Timestamptz()

  userRole UserRole[]
}

enum Roles {
  student
  professor
  admin
  super_admin
}
```

---

## 🔐 Access Control Matrix

| Endpoint | HTTP Method | Full Path | Auth Required | Allowed Roles |
|---|---|---|---|---|
| Get All Roles | `GET` | `/api/v3/auth/roles` | No | Public |
| Get Role by ID | `GET` | `/api/v3/auth/roles/:role_id` | No | Public |
| Create Role | `POST` | `/api/v3/auth/roles` | Not mounted | Handler exists; route is commented out |
| Update Role | `PUT` | `/api/v3/auth/roles` | Not mounted | Handler exists; route is commented out |
| Delete Role | `DELETE` | `/api/v3/auth/roles/:role_id` | Not mounted | Handler exists; route is commented out |

---

## 📡 Endpoint Specifications

### 1. Get All Roles
Retrieves all configured system roles.

- **HTTP Method**: `GET`
- **Path**: `/api/v3/auth/roles`
- **Auth**: None (Public)
- **Response (200 OK)**:
```json
{
  "success": true,
  "message": "Roles fetched successfully",
  "result": [
    {
      "id": "a11979b9-d2b3-46fa-a832-6bf797621c83",
      "name": "student",
      "created_at": "2026-01-01T00:00:00.000Z",
      "updated_at": null
    },
    {
      "id": "f29079b9-d2b3-46fa-a832-6bf797621c84",
      "name": "professor",
      "created_at": "2026-01-01T00:00:00.000Z",
      "updated_at": null
    },
    {
      "id": "c39079b9-d2b3-46fa-a832-6bf797621c85",
      "name": "admin",
      "created_at": "2026-01-01T00:00:00.000Z",
      "updated_at": null
    },
    {
      "id": "d49079b9-d2b3-46fa-a832-6bf797621c86",
      "name": "super_admin",
      "created_at": "2026-01-01T00:00:00.000Z",
      "updated_at": null
    }
  ]
}
```
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to fetch roles", "error": "role_fetch_failed" }`

---

### 2. Get Role by ID
- **HTTP Method**: `GET`
- **Path**: `/api/v3/auth/roles/:role_id`
- **Path Parameters**: `role_id` (string, required): UUID of the Role.
- **Response (200 OK)**: Returns the single `Role` entity.
- **Error (404 Not Found)**: `{ "success": false, "message": "Role not found", "error": "role_not_found" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to fetch role", "error": "role_fetch_failed" }`

---

### 3. Create Role
- **HTTP Method**: `POST`
- **Path**: `/api/v3/auth/roles`
- **Request Body**: `{ "name": "student" }`
- **Response (201 Created)**: `{ "success": true, "message": "Role created successfully", "result": "uuid" }`
- **Error (409 Conflict)**: `{ "success": false, "message": "Role with this name already exists", "error": "role_already_exists" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to create role", "error": "role_create_failed" }`

---

### 4. Delete Role
- **HTTP Method**: `DELETE`
- **Path**: `/api/v3/auth/roles/:role_id`
- **Protected Logic**: If `role.name === 'super_admin'`, deletion is aborted with `400 Bad Request` (`"Super admin role cannot be deleted"`, error code `"super_admin_protected"`).
- **Response (200 OK)**: `{ "success": true, "message": "Role Deleted Successfully!", "result": 1 }`
- **Error (404 Not Found)**: `{ "success": false, "message": "Role not found", "error": "role_not_found" }`
- **Error (500 Server Error)**: `{ "success": false, "message": "Failed to delete role", "error": "role_delete_failed" }`

> Note: `POST /roles`, `PUT /roles`, and `DELETE /roles/:role_id` are currently commented out in [src/routes/roleRoutes.ts](../src/routes/roleRoutes.ts).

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

### `GET /api/v3/auth/roles`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 500 | Failed to fetch roles | `role_fetch_failed` |

### `GET /api/v3/auth/roles/:role_id`

- **Auth**: Public

| HTTP | message | error |
|---|---|---|
| 404 | Role not found | `role_not_found` |
| 500 | Failed to fetch role | `role_fetch_failed` |

### Not mounted

These handlers exist in `roleController.ts`, but the routes are commented out in `roleRoutes.ts`, so they are not reachable.

#### `POST /api/v3/auth/roles`

| HTTP | message | error |
|---|---|---|
| 409 | Role with this name already exists | `role_already_exists` |
| 500 | Failed to create role | `role_create_failed` |

#### `PUT /api/v3/auth/roles`

| HTTP | message | error |
|---|---|---|
| 404 | Role not found | `role_not_found` |
| 409 | Role with this name already exists | `role_already_exists` |
| 500 | Failed to update role | `role_update_failed` |

#### `DELETE /api/v3/auth/roles/:role_id`

| HTTP | message | error |
|---|---|---|
| 400 | Super admin role cannot be deleted | `super_admin_protected` |
| 404 | Role not found | `role_not_found` |
| 500 | Failed to delete role | `role_delete_failed` |
