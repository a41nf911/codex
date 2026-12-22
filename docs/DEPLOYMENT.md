# Deployment

The build is a static folder. Any HTTPS host works; HTTPS is needed for offline play and motion.

- **GitHub Pages (free for public repositories):** Settings > Pages > Source: GitHub Actions, then Actions > Deploy to GitHub Pages > Run workflow. The workflow file must be on the default branch before GitHub shows the button.
- **Vercel:** import the repository. `vercel.json` sets the build and security headers.

No environment variables or secrets are needed. After deploying, load the page once, check the browser console, and use Settings > Storage to confirm offline play. Players see an update notice in the menu when a new version is live.
