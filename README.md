# ScreenFile
Your cinema. Your story.

## Run locally
1. Install Node.js 22 or newer. Extract this folder and open it in VS Code.
2. Copy `.env.example` to `.env` and paste your TMDB API Read Access Token after `TMDB_READ_TOKEN=` (or v3 key after `TMDB_API_KEY=`). Never commit `.env`.
3. Run `npm run dev` and visit http://localhost:5173. No dependencies needed.
4. Search TMDB or use manual entry without credentials.

## Deploy to Vercel
Upload the folder contents to a new GitHub repository (not the .env). Import the repository in Vercel, use Other framework, no build command, output directory `public`, Node 22+, and add `TMDB_READ_TOKEN` under Environment Variables. Redeploy. The API proxy keeps the token server-side; public requests can consume TMDB quota, so add rate limiting or authentication before large-scale publication.

## Features and limits
Movie/TV library, status filters, favourites, editable rating/date/synopsis/reviews, spoiler collapse, episode checkboxes, cinematic logos/backdrops when TMDB supplies them, dashboard, responsive layout, light/dark theme, local storage, backup/restore, read-only snapshot links. Snapshots include reviews and may be too long for large collections; they are not live links. Anyone with the link can read it. Local storage is browser-specific; export backups. Supabase live sync, account login, season ratings and annual wrapped are not implemented in this version. No actual video playback. Add the approved TMDB logo from https://www.themoviedb.org/about/logos-attribution before public deployment; the required attribution sentence is already present. Live TMDB calls require your credentials.

## Supabase edition
Copy the existing .env into this folder locally (never commit it). Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, plus TMDB_READ_TOKEN. Use the existing screenfile_collection table and owner RLS policies. Visitors see public entries; the owner logs in with the Supabase email/password. Login is in-memory; sign in again after refresh or token expiry. Reload the page to see changes from another device. Existing local collection can be imported on first login if the cloud collection is empty. Export a backup before importing/replacing data. Concurrent changes are not merged automatically. Live Supabase/TMDB connectivity must be tested after deployment.
