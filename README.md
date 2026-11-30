# AvESLuTion Kinoframe

> 🌐 **Part of the [avescheong Unified Ecosystem Hub](https://avescheong.github.io/GitHub_Aves_Cheong/)** — explore the live interactive map, 3D Cosmos, and all connected projects.

An image-to-video animation studio with real-time HTML5 Canvas VFX, stereo procedural Web Audio, customizable cubic-Bézier easing curves, WebM video export, and optional server-side AI video generation.

## Highlights (v1.0.0)

- **Real-Time Browser Motion Engine**: Zero-API-key local animation with 16:9 / 9:16 framing, 720p & 1080p export at 30/60 fps, color grading presets, and PNG frame snapshots.
- **26+ Placeable VFX Layers**: Elemental, anime superpowers (`Laser Eyes`, `Kamehameha`, `Summoning Rune`, `Super Aura`, `Spirit Bomb`, `Sakura Storm`, `Anime Glint`, `Impact Frame`), and After Effects–style cinematic effects (`Lens Flare`, `God Rays`, `Saber Beam`, `Shockwave`, `RGB Glitch`, `Cyber Portal`, `Speed Lines`, `Bokeh`, `Light Leak`).
- **Interactive Stage Controls**: Drag pins directly on the frame, set Camera Aim focal targets, adjust per-layer Particle Gravity, Color Hue Shift, scale, rotation, z-order, and Before/After split comparison.
- **Visual Easing Curve Editor**: Interactive cubic-Bézier graph with draggable P1/P2 tangent handles, speed shading, live preview track, presets (`Linear`, `Ease-In`, `Ease-Out`, `Ease-InOut`, `Snap Out`, `Overshoot`), and unified or split **Camera** / **Effects** acceleration profiles.
- **Action Timing Tracks & Beat-Sync Impact**: Sequence staggered effect hits on the timeline with automatic camera punch and stereo procedural sound effects.
- **Custom Presets & Undo/Redo**: Save, apply, rename, update, and delete custom motion + VFX presets locally.
- **Optional AI Video Mode**: Supports generative image-to-video, edit, and extend workflows when `GEMINI_API_KEY` is configured on the server.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Environment Variables (Optional)

Browser Motion works completely offline without any API keys. To enable the optional **AI Video** tab, copy `.env.example` to `.env` and set your key:

```bash
cp .env.example .env
```

## Build & Production Start

```bash
npm run release   # runs TypeScript check + Vite production build
NODE_ENV=production npm start
```
