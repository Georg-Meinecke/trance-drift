# Repository workflow

This repo is the source of truth for TRANCE DRIFT and is deployed with GitHub Pages.

- **Live site:** https://georg-meinecke.github.io/trance-drift/
- **Deploy source:** `main` branch, repository root.
- **Rule:** commit and push every change to `main`. GitHub Pages rebuilds automatically after each push.
- No build step — `index.html`, `style.css`, `game.js`, and `README.md` are served directly.

## Deploy a change

```powershell
git add -A
git commit -m "describe the change"
git push
```

The site is usually live again within 30–60 seconds.
