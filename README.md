# Consistency

A mobile-first Progressive Web App (PWA) built for iPhone (no App Store fee) to track daily nutrition, custom ingredients & recipes, barcode food scanning, water intake, and body weight progress.

## Tech Stack (100% Free Hosting)

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS v4 + `vite-plugin-pwa`
- **Database & Auth:** [Supabase](https://supabase.com/) (PostgreSQL + Row Level Security + Email/Password & Google Auth)
- **Barcode Scanning:** Native `getUserMedia` + `@zxing/library` (+ photo capture fallback) + free [Open Food Facts API](https://world.openfoodfacts.org/)
- **Charts:** Recharts
- **Hosting:** [Vercel](https://vercel.com/) (free Hobby tier with automatic HTTPS & GitHub deploys)

## Features

- **Daily Dashboard (`Danas`):** Calorie progress ring, macro progress bars (Protein / Carbs / Fat), quick water logging (`+200 ml`, `+250 ml`, `+500 ml`, custom, undo), and meal logs grouped by Breakfast / Lunch / Dinner / Snack.
- **Shared Ingredient Catalog (`Hrana`):** Any authenticated user can search or add ingredients (per 100g/100ml). Everyone benefits when a local product is added once.
- **Barcode Scanner:** Scan product barcodes with your iPhone camera. Checks the shared Supabase catalog first, then queries Open Food Facts automatically, and falls back to a prefilled manual form if the product is not yet listed.
- **Private Custom Recipes (`Moji recepti`):** Combine ingredients with exact gram/ml amounts, auto-calculate totals and per-serving macros, and log a whole meal with one tap.
- **Body Weight & Progress Charts (`Napredak`):** Log weight measurements and view 7/30/90-day charts for weight, daily calories, and water intake.
- **Goals & TDEE Calculator (`Profil`):** Manually set daily targets or calculate recommended calories and macros using the Mifflin-St Jeor TDEE calculator.

---

## Setup & Free Deployment Guide

### 1. Create a Free Supabase Project
1. Go to [supabase.com](https://supabase.com/) and create a free project (no credit card required).
2. Open **SQL Editor → New Query**, paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon public** key (`VITE_SUPABASE_ANON_KEY`)
4. *(Optional)* For instant sign-up without email verification during personal testing: go to **Authentication → Providers → Email** and disable **Confirm email**.
5. *(Optional)* For **Google Login**: enable Google under **Authentication → Providers → Google** using a Google Cloud OAuth Client ID and add your Vercel URL to **Authentication → URL Configuration → Site URL & Redirect URLs**.

### 2. Run Locally
```bash
npm install
cp .env.example .env.local
# Paste your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY into .env.local
npm run dev
```

### 3. Deploy for Free on Vercel
1. Go to [vercel.com](https://vercel.com/) and sign in with GitHub.
2. Click **Add New → Project** and import `Lazinho01/consistency`.
3. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Click **Deploy**. Every future `git push` to `main` deploys automatically over HTTPS (required for iPhone camera barcode scanning).

### 4. Install on iPhone Home Screen
1. Open your Vercel link in **Safari** on iPhone.
2. Tap the **Share** button (square with upward arrow).
3. Tap **Add to Home Screen** → **Add**.
