# RepTracker setup
1. Supabase: create a project. SQL Editor > paste schema.sql > Run.
2. Copy .env.example to .env and fill in the Project URL and anon/publishable key (project API settings).
3. Run: npm install, then npm run dev. Before deploying: npm run build.
4. Push to GitHub. In Vercel, import the repo (framework: Vite) and add the same two variables.
5. Supabase > Authentication > URL Configuration: set Site URL to your Vercel URL, and add http://localhost:5173 to Redirect URLs.
6. Google login: in Google Cloud Console create an OAuth client (Web). Use the callback URL shown under Supabase > Authentication > Providers > Google, then paste the client ID and secret there.
7. Phone: open the Vercel URL in Chrome > Share or menu > Add to Home Screen. Sign in from that icon.
   If Google sign-in misbehaves inside the icon, use email and password.
