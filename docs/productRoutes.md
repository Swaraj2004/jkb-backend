# Products Sample API Documentation

- **Route Source**: [src/routes/productRoutes.ts](../src/routes/productRoutes.ts)
- **Controller Source**: [src/controllers/batchController.ts](../src/controllers/batchController.ts)
- **Mount Point**: `/api/v3/api/products` in [src/server.ts](../src/server.ts)

---

## 🎯 Overview & Purpose

The `productRoutes` module provides an example testing and health-check endpoint for verifying server reachability, response serialization, and routing middleware operation.

---

## 📡 Endpoint Details

### 1. Retrieve Example Products
Returns a static mockup array of sample inventory products.

- **HTTP Method**: `GET`
- **Path**: `/api/v3/api/products/`
- **Auth**: None (Public)
- **Response (200 OK)**:
```json
[
  {
    "id": 101,
    "name": "Laptop"
  },
  {
    "id": 102,
    "name": "Phone"
  }
]
```

## Error codes returned by each endpoint

`GET /api/v3/api/products/` returns a static JSON array. It does not use `success` / `message` / `error`, and its handler has no endpoint-specific error response. Global transport failures before or outside the handler use the standard envelope described in [README.md](./README.md).
