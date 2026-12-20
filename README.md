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

## Assets
Images and uploaded media are stored in Floot Storage and referenced by their `/_cdn/static/` URLs. The storage binaries are not part of this source-code export and must be exported or re-uploaded separately if the app is moved to another host.

## Export scope
This initial GitHub sync includes the production application source files and PWA manifest. Floot-generated examples, test specs, and `static/__dev/` workspace-only files were excluded. No `.env` files, access tokens, passwords, or database contents were exported.
