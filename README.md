# TRANCE DRIFT

A hypnotic one-thumb tunnel runner for the browser. Slip through a fractal eye, gather light, and let the void pass.

No Flash plugin, no build step, no dependencies — just Canvas 2D and Web Audio.

**Play online:** https://georg-meinecke.github.io/trance-drift/

## Run it locally

Open `index.html` directly, or serve the folder for the most reliable storage/audio behaviour:

```bash
python -m http.server 8123
# then open http://localhost:8123
```

## Controls

| Action | Input |
| --- | --- |
| Drift | Drag anywhere with a finger or mouse |
| Drift (desktop alt) | Arrow keys or WASD |
| Start / retry | Click the button, or Space / Enter |
| Pause | On-screen pause button, P, or Esc |

## The loop

- **Sparks** fly out of the vanishing point. Catch them to raise your combo and score. The eye drifts in a compact central field, and near-miss light is gently drawn in, so lining up a catch stays forgiving.
- **Void shards** also fly toward you. Three touches end the run.
- Combo climbs from x1 to x5, then drains if you stop collecting.
- Speed, void density and void aggression ramp over time. Every 500 points shifts the tunnel's palette.
- Best score, sound and motion preferences are stored in `localStorage`.

## Settings

- **Sound** — toggle from the title, the pause screen or the HUD.
- **Motion** — calms the ring rotation, screen shake, trails and the iris-close transition. Defaults to your system's reduced-motion preference.

The visuals are deliberately flash-safe: no full-screen strobing. Rotating patterns can still be uncomfortable; use Motion calm if needed.

## Files

```
index.html   markup, HUD, overlays
style.css    layout, responsive UI, title/pause/game-over styling
game.js      simulation, fractal rendering, input, audio, persistence
```

## Tuning

Most gameplay values live in the `CONFIG` object at the top of `game.js`: tunnel size, speed ramp, catch radius, lives, combo duration, spawn depths and ring count. `drawRings`, `drawDust` and `spawnHazard` are the easiest places to adjust the look and pressure.

Built with vanilla JavaScript. Everything on screen is drawn procedurally; there are no image or audio assets.
