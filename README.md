# Soft Information Technology Ltd — Enterprise Management System

Source export from Floot project `df7c43b1-745d-4fa2-99b3-4988f9e7ad9c`.

## Project structure
- `pages/` — application routes and page layouts
- `components/` — reusable UI and application components
- `helpers/` — shared frontend/backend utilities
- `endpoints/` — server-side API handlers and schemas
- `base.css` — global design tokens and styles
- `static/manifest.json` — installable PWA manifest

## Runtime and deployment
This application was authored for the Floot runtime. It uses Floot-managed services and environment configuration for backend/database, authentication, storage, messaging and other integrations. Those secrets and service credentials are intentionally not committed to this repository. Configure the corresponding Floot resources and environment variables in the target runtime before attempting to run or deploy this source elsewhere.

## Commercial catalogue and sales enquiries
The commercial catalogue, services and sales-lead workflow use the schema in `migrations/20261224_01_commercial_catalog_sales.sql`. The migration is intentionally unapplied by this repository change; do not run it against production without the required approval and a verified backup. Before applying it, confirm the deployed PostgreSQL role enum is named `user_role`, then apply the migration before deploying code that uses the new tables or `sales` role. Regenerate `helpers/schema.tsx` with the Floot Kysely code generator after migration. It seeds only product categories and service descriptions; product prices, specifications, stock and availability must be entered by an authorised administrator.

## Assets
Images and uploaded media are stored in Floot Storage and referenced by their `/_cdn/static/` URLs. The storage binaries are not part of this source-code export and must be exported or re-uploaded separately if the app is moved to another host.

## Export scope
This initial GitHub sync includes the production application source files and PWA manifest. Floot-generated examples, test specs, and `static/__dev/` workspace-only files were excluded. No `.env` files, access tokens, passwords, or database contents were exported.
