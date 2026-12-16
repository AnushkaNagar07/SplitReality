# SplitReality

**one moment infinite realities**

SplitReality is a full-stack AI-powered conversational alternate-reality storytelling application. Enter any "what-if" scenario, memory, decision, or hypothetical event; explore 3–4 distinct AI-generated alternate timelines; step inside any storyline conversationally; regenerate new possibilities without losing past versions; and branch any moment into an independent timeline.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, GSAP (`ScrollTrigger`), Three.js, React Router, `@supabase/supabase-js`
- **Backend API Server (`server/`)**: Express + Zod + OpenAI SDK (Structured JSON Outputs, timeouts, retries, rate limiting) + Supabase Admin JWT verification
- **Database & Auth (`supabase/migrations/001_initial_schema.sql`)**: PostgreSQL schema (`profiles`, `sessions`, `realities`, `conversations`, `messages`, `saved_realities`) with Row Level Security (RLS) and guest-exploration claiming
- **Supabase Edge Functions (`supabase/functions/`)**: Dedicated functions for `generate-realities`, `continue-story`, `regenerate-realities`, `regenerate-story`, `create-branch`, `save-reality`, and `delete-reality`

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Fill in your credentials:
   - `OPENAI_API_KEY` — required for real AI reality generation and storytelling (kept strictly server-side)
   - `OPENAI_MODEL` — defaults to `gpt-4o-mini`
   - `VITE_SUPABASE_URL` — your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY` — your Supabase public anon key (safe for browser auth)
   - `SUPABASE_SERVICE_ROLE_KEY` — your Supabase service role key (kept strictly server-side)

3. Apply the Supabase database migration:
   - Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor (or via `supabase db push`).

4. Run the full-stack development environment (API server + Vite frontend):
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:8787`

5. Production build & start:
   ```bash
   npm run build
   npm start
   ```

## Deploying Supabase Edge Functions (Optional)

```bash
supabase secrets set OPENAI_API_KEY=... OPENAI_MODEL=gpt-4o-mini
supabase functions deploy generate-realities continue-story regenerate-realities regenerate-story create-branch save-reality delete-reality
