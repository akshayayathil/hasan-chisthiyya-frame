# Hasan Chisthiyya Academy — Sanad 2027 Photo Frame Generator

Ultra-lightweight, mobile-first, 100% client-side photo frame generator for **Hasan Chisthiyya Academy's 4th Anniversary & Sanad Conferment (Silver Jubilee Celebration)**, organized by **Ajmeer Khaja Gareeb Nawaz Charitable Trust (A.G.N.C.T)**.

## Features
- **Zero Backend & 100% Private:** All image cropping and compositing runs locally in the browser via HTML5 `<canvas>`. No photos leave the user's device.
- **Image-Only Quick Flow:** Upload a photo, drag/pinch/zoom/rotate to frame it cleanly inside the official portrait window, and download the HD PNG.
- **Palette Matched to Official Frame:** Royal Navy Blue (`#1C2C5A`), Warm Amber Gold (`#F5AD1B`), and cool off-white (`#F4F6FB`).
- **HD Output:** Generates crisp `3867×4898px` lossless PNG frames matching the native resolution of `assets/frame.png` (automatically capped to ~15.5 MP on iOS Safari to stay within its canvas pixel limit).
- **Cross-Device Ready:** Works smoothly on Android Chrome, iOS Safari, Firefox, and WhatsApp/Instagram in-app browsers with a press-and-hold fallback modal and native Web Share support.

## Run Locally
```bash
npm run dev
```
Then open `http://localhost:3000` (or open `index.html` directly / use VS Code Live Server).

## Replacing `assets/frame.png`
Update `FRAME_CONFIG` at the top of `app.js` if you replace the frame with a different size or cutout shape:
- `canvasWidth`, `canvasHeight`, `bgColor`
- `cutout.shape`: `'roundedRect'`, `'rect'`, or `'circle'`
- `cutout.x`, `cutout.y`, `cutout.width`, `cutout.height`, `cutout.borderRadius`

## Instant Deployment on Vercel
Push this folder to GitHub (or run `npx vercel`) with **Framework Preset: Other** and no build step.
