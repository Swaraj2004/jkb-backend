# Legacy College Prediction API Documentation (Deprecated)

- **Route Source**: [src/routes/predictRoutes.ts](../src/routes/predictRoutes.ts)
- **Mount Status**: Unmounted in [src/server.ts](../src/server.ts) (Superceded by [src/routes/mhai_routes.ts](../src/routes/mhai_routes.ts)
- **Status**: ⚠️ **Deprecated / Stubbed**

---

## 🎯 Overview & Migration Guide

This file contains early prototype endpoints for predicting engineering colleges based on scores and location.

> [!NOTE]
> All active college prediction endpoints have been moved to **Maharashtra AI College Predictor** (`src/routes/mhai_routes.ts` & `src/controllers/mhai_controller.ts`), mounted at `/api/v3` in [server.ts](../src/server.ts). Please refer to [mhai_routes.md](./mhai_routes.md) for production implementations.

---

## 📡 Stubbed Endpoints Reference

### 1. `POST /predict-colleges-by-score`
- **Swagger Tag**: `College Prediction`
- **Schema Reference**: `ListCollegesByScore`
- **Current Status**: Handler body is commented out in source.
- **Migration Target**: `POST /api/v3/predict-colleges-by-score` (documented in [mhai_routes.md](./mhai_routes.md).

### 2. `POST /predict-colleges-by-location`
- **Swagger Tag**: `College Prediction`
- **Schema Reference**: `ListCollegesByLocation`
- **Current Status**: Handler body is commented out in source.
- **Migration Target**: `POST /api/v3/predict-colleges-by-location` (documented in [mhai_routes.md](./mhai_routes.md).

## Error codes returned by each endpoint

Both handlers in `predictRoutes.ts` are commented out, and the router is not mounted in `server.ts`. They do not return the `{ success, message, error }` envelope. Use the Maharashtra predictor routes in [mhai_routes.md](mhai_routes.md), which return `college_fetch_failed` on failure.
