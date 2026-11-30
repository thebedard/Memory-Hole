# Memory Hole

A browser game for OpenGame Game Jam #1.

By day you are Sam Whitlow, a Content Specialist at the **Department of Public Affairs**, working tickets on PACE, a deliberately dull government intranet. You correct the archive so the Grocery Credit was always lower, write the official "Myth vs. Fact" debunks of conspiracy theories that are true, and site HERD Community Safety Nodes (license-plate cameras) on a GIS map.

By night you sneak through Ward 9 to meet Jo, past the cameras you sited that afternoon, KNOCK doorbells, pigeon drones and patrolling Community Safety Ambassadors. Every lie you publish by day becomes something you have to sneak past by night.

Three days, three nights, then the exit interview.

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Move |
| Shift | Sneak (hold inside a hedge to hide) |
| Space | Run (loud) |
| E | Interact, photograph evidence |
| Q | Drop or pick up your phone (it shares your location every 30 s) |
| M | Map |
| Esc / P | Pause |

The day half is played with the mouse.

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # static build in dist/
```

## How it's built

- Vanilla JavaScript and Canvas 2D, bundled with Vite. No engine.
- Ward 9 is one 96 × 64 tile map shared by the night level and the daytime GIS siting tool, so the cones you place by day are exactly the cones you dodge at night.
- All art is drawn in code at boot: rooftops, cars, wet asphalt, hedges. Lighting is a baked light map multiplied over the frame, plus live flashlights, flickering signs and capture flashes.
- All sound is synthesized with WebAudio: rain, streetlight buzz, footsteps, camera shutters, pigeon coos, office hum and bland hold music.
- Typefaces: Public Sans, Merriweather, IBM Plex Mono and Caveat (SIL Open Font License), bundled so the game runs offline.
- The OpenGame SDK is used only to honour the host page's pause and mute. The game makes no network calls and keeps no analytics; progress is saved in the browser.

## Fiction

The Department, HERD, KNOCK, CivicConnect, the Avian Wellness Program, Valdoria, the Kestrel Republic and Ward 9 are fictional. The game borrows ideas from Orwell's *Nineteen Eighty-Four* (the memory hole, doublethink, retired words) but none of its characters, names or text.
