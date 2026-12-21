# attendEase — College Attendance & Lab Tracker

A full-stack college attendance, lab, and timetable tracker built for **IInd Yr. CSE • CTAE** using **Next.js (App Router)**, **Vanilla CSS**, **Vercel Serverless API Routes**, and **Supabase (PostgREST + Google OAuth)**.

---

## Features

- **Google OAuth Auth Gate:** Dedicated Login / Register screen powered by Supabase Google OAuth, with Logout support.
- **Dashboard:** Overall attendance hero card, theory & practical lab stats, excluded days (`cancelled` / `holiday` / `exam`), vertical attendance bar chart with target threshold line, session status breakdown, recent attendance logs, today's schedule quick-mark, and subject health indicators.
- **Mark Attendance:** Date-based daily schedule logger (`P` Present, `A` Absent, `T` Cancelled, `H` Holiday) plus quick course counters persisted to Supabase.
- **Weekly Timetable:** Official CTAE CSE Monday–Saturday timetable with `Batch A` / `Batch B` / `Show Both` views and course legend.
- **Subjects & Labs:** Filterable course cards (`All`, `Subjects`, `Labs`, `Activity`) with `+ Present` / `+ Absent`, add subject/lab, and delete support.
- **Exam Week:** Schedule and manage Mid-Sem / End-Sem / Practical exam weeks persisted to Supabase.
- **75% Margin Calculator & What-If Simulator:** Calculate safe skips or required consecutive classes and simulate upcoming attendance.
- **Theme Support:** Dark theme by default with a `Dark` / `Light` / `System` toggle persisted in `localStorage`.

---

## Tech Stack

- **Frontend & UI:** Next.js 15 (App Router, React 19, TypeScript) + Vanilla CSS (`src/app/globals.css`)
- **Backend:** Next.js API Route Handlers (`src/app/api/*`, deployed as Vercel Serverless Functions)
- **Database:** Supabase PostgreSQL via PostgREST with Row Level Security (`auth.uid() = user_id`)
- **Authentication:** Supabase Auth (`@supabase/ssr` + Google OAuth)
- **Hosting:** Vercel

---

## Folder Structure

```text
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── attendance/route.ts   # GET/POST attendance logs & subject totals
│   │   │   ├── exams/route.ts        # GET/POST/DELETE exam weeks
│   │   │   ├── health/route.ts       # Health check endpoint
│   │   │   ├── profile/route.ts      # GET/PATCH student batch & target %
│   │   │   └── subjects/route.ts     # GET/POST/DELETE subjects & first-login seed
│   │   ├── auth/callback/route.ts    # Google OAuth PKCE callback handler
│   │   ├── globals.css               # Design tokens & dark/light theme styles
│   │   ├── layout.tsx                # Root layout (default data-theme="dark")
│   │   └── page.tsx                  # Server entry reading Supabase session
│   ├── components/
│   │   └── AttendEaseApp.tsx         # Auth gate, dashboard, timetable, subjects, exams, calculator
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts             # Browser Supabase client
│   │   │   └── server.ts             # Server Supabase client
│   │   └── timetable.ts              # CTAE CSE weekly timetable & official course legend
│   └── middleware.ts                 # Refreshes Supabase auth session cookies
├── supabase/
│   └── schema.sql                    # Database schema & RLS policies
├── .env.local.example                # Environment variables template
├── next.config.ts
├── package.json
├── tsconfig.json
└── vercel.json
```

---

## Local Setup (For Teammates)

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/radha0619/attendEase.git
cd attendEase
npm install
```

### 2. Configure Supabase Database

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the contents of `supabase/schema.sql`, and click **Run** to create `profiles`, `subjects`, `attendance_logs`, and `exams` with Row Level Security enabled.

### 3. Configure Google OAuth

1. In [Google Cloud Console](https://console.cloud.google.com), create an **OAuth 2.0 Client ID (Web application)**:
   - **Authorized JavaScript origins:** `http://localhost:3000`
   - **Authorized redirect URIs:** `https://<YOUR_SUPABASE_PROJECT_ID>.supabase.co/auth/v1/callback`
2. In **Supabase Dashboard → Authentication → Providers → Google**, enable Google and paste your **Client ID** and **Client Secret**.
3. In **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000`
   - **Redirect URLs:** add `http://localhost:3000/auth/callback` (and `https://<your-vercel-domain>/auth/callback` for production).

### 4. Set Environment Variables

Copy `.env.local.example` to `.env.local` in the project root:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<YOUR_SUPABASE_PROJECT_ID>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_PUBLIC_KEY>
```

### 5. Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first Google sign-in, your profile and default CTAE CSE subjects are automatically seeded in Supabase.

---

## Deploying to Vercel

1. Import the GitHub repository in [vercel.com](https://vercel.com).
2. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` under **Project Settings → Environment Variables**.
3. Deploy and add `https://<your-vercel-domain>/auth/callback` to **Supabase → Authentication → URL Configuration → Redirect URLs** and `https://<your-vercel-domain>` to Google OAuth **Authorized JavaScript origins**.
