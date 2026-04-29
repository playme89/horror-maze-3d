# Maze Stalker

Small browser horror game prototype built as a single self-contained project.

## Features

- Pseudo-3D maze rendering with canvas raycasting
- First-person movement and mouse look
- A roaming enemy that patrols, gains line of sight, then chases the player
- Rising tension, screen darkening, false apparitions, and a jumpscare event
- Exit goal, game over screen, restart flow, and minimap
- No sound effects

## Run locally

You can still open `index.html` directly in a browser.

For the same setup used by Railway, run:

```powershell
node server.js
```

Then open `http://localhost:3000`.

You can also use:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Deploy to Railway

1. Put this folder in a GitHub repository.
2. Create a new project in Railway.
3. Choose `Deploy from GitHub repo`.
4. Select this repository.
5. Railway will detect `package.json` and run `npm start`.
6. After deploy completes, open the generated Railway domain.

No database or environment variables are required.

## Controls

- `WASD`: move
- `Mouse`: look around
- `Shift`: sprint
- `R`: restart
