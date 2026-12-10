# Deploying Shipwrecked to Vercel (free Hobby plan)

Shipwrecked builds to a fully static site (`output: 'static'` in `astro.config.mjs`), so **no adapter and no extra configuration** are needed.

1. **Check locally first**
   ```bash
   npm install
   npm run build
   npx astro check
   ```
   The build must succeed and `astro check` must report 0 errors.
2. **Push to GitHub**: commit and push `main` to `Calvin-CS-classrooms/cs336-a11-<you>`.
3. **Import into Vercel**: at [vercel.com](https://vercel.com), choose **Add New… → Project**, then **Import** the repository. If the classroom organization isn't listed, use **Adjust GitHub App Permissions** to grant Vercel access to that repository.
4. **Keep the detected settings**: Framework Preset **Astro**, build command `npm run build`, output directory `dist`, install command `npm install`.
5. **Node version**: under **Settings → Build & Deployment → Node.js Version**, choose **24.x**. This matches `engines.node` in `package.json`; Astro 7 needs Node 22.23.4 or newer.
6. Click **Deploy**. When it finishes, open the production URL, play a few days, and check the browser console for errors.
7. **Put the URL at the top of `README.md`**, then commit and push. Every push to `main` redeploys automatically.

Reference: Astro's guide to [deploying on Vercel](https://docs.astro.build/en/guides/deploy/vercel/).
