# Ghost Ball

A shot trainer for pool, snooker and Russian pyramid that runs in the browser, in English and Russian. Declare a shot, watch the physics, read why it went where it went.

**Play it:** https://lexxmark.github.io/ghost-ball/ (rebuilt from `main` on every push).

    npm install
    npm test
    npm run build        # dist/ghost-ball.html, open it in a browser
    npm run serve        # or edit src/ live at http://localhost:8080

The built page loads three.js and its fonts from the internet. For a fully offline copy use
`npm run build:local` and open `dist/test.html`.

To use it on a phone, serve `dist/` (`python3 -m http.server --directory dist`) and open the laptop's
address from a device on the same network.

Architecture, conventions and the roadmap are in `CLAUDE.md`.

MIT licensed, see `LICENSE`.
