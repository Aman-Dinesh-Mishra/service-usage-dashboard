# Service Usage Dashboard

A small React, TypeScript, Vite and Express dashboard for the supplied October 2026 service usage data.

## Live dashboard

[Open the Service Usage Dashboard](https://service-usage-dashboard-7mma.onrender.com/)

The dashboard and API are deployed together as a public Render web service. The service uses Render's Free plan and may spin down during inactivity, which can delay the first request after a quiet period. The app has no authentication; it currently uses the supplied sample dataset.

## Run locally

Requirements: Node.js 20 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173. The Vite server proxies `/api` requests to Express on port 3001. `npm start` runs Express locally on port 3001.

## Render deployment

Render uses the root `render.yaml` Blueprint to create one Node web service. The build command installs the development dependencies required by TypeScript, runs the tests, then typechecks and builds the frontend. Express serves the built dashboard and API from the same origin. The health check is `/api/health`.

## API

- `GET /api/health` - service status and source/canonical record counts.
- `GET /api/usage?service=all&from=2026-10-01&to=2026-10-30` - observations with row warnings and data-quality metadata.
- `GET /api/usage/summary?service=all&from=2026-10-01&to=2026-10-30` - KPIs, service comparison, trend points, insights and quality metadata.

`service` accepts `all` or the normalized service name. Dates are inclusive ISO calendar dates. Invalid date ranges return HTTP 400.

The usage endpoint includes source-wide quality metadata. The summary endpoint scopes quality counts to its service and date filters; a selected service-day with no row is still reported as missing. Currency totals are accumulated in integer cents.

## Data decisions

The original file in Downloads is not modified; its exact JSON is copied to `public/service-usage.json` for a self-contained project. Input records are validated before processing. Identical rows sharing date, case-normalized service and region are counted once in operational calculations, with duplicate details retained in quality metadata. Case normalization is used for grouping but the raw service field is preserved. The Oct 19 `Payments-API` row is retained and flagged because it is not identical to the same-key `payments-api` row. Negative costs remain visible in source data and warnings but are excluded from cost totals. Null latency remains null and is omitted from latency averages. Missing daily observations are represented as null trend points, never zero.

Source inspection verified 241 rows and 8 normalized services. It found the Oct 12 identical duplicate, the suspicious Oct 19 case-normalized key collision, the negative search cost on Oct 9, and two null latency values. Contrary to the brief, a web-gateway observation exists on Oct 25. The actual missing service-day is web-gateway on Oct 19, the same date as the suspicious Payments-API row; identity is preserved and no replacement is fabricated.

## Metric formulas

- Error rate = total errors / total requests x 100.
- Operational cost = sum of nonnegative costs after exact duplicate removal.
- Average p95 = arithmetic mean of available p95 values; null values are omitted.

## Checks

```sh
npm test
npm run build
```
