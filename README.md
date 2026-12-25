# Portfolio — Anatolii Kiselev

https://anleokiselev.github.io — products shipped at Sber, Gazprombank and Mercuryo, AI tools and personal projects.

`/` is the neutral version, `/a/` the Product profile, `/b/` the Project profile; each has an index and four case pages.

## Analytics

Amplitude is loaded on every page from `amplitude.js`. Put the project's browser API key into `AMPLITUDE_API_KEY` there; while it is empty nothing loads. No cookies (identity in sessionStorage), the SDK sends the IP (for geo), no click or form capture.

## 3D scenes

This is a switchable showcase of screenshots, not running apps; the working demos are linked from the text.

`js/scenes.js` runs the scenes. There is no WebGL: the phone (9 angles) and the laptop (7 lid positions) are path-traced pictures in `img/3d`, and an HTML layer with real screenshots is mapped onto the glass using the corner coordinates in `js/scene-meta.js`. At rest the device is a plain picture; while it turns or the lid opens, all angles are drawn on one shared canvas, which keeps memory and per-frame work low. To change a screen, replace a file in `img/screens` (phone 560×1212, laptop 1440×900). Without JavaScript, or if a script or device picture fails to load, each case shows a flat screenshot. With reduced motion, one still picture per device is loaded and autoplay is off.

## Design rules

The chrome is neutral on purpose: colour comes only from the rendered devices and their light. One ivory button per view, everything else is quiet. Tokens are at the top of `css/site.css`. Avoid animated blur, scroll-driven animation on many elements and permanent `will-change`: each was measured and costs frames.

## Checks

`python tests/check_site.py --browser chromium|webkit` runs every check and saves a log, screenshots and videos. On pull requests GitHub runs both browsers (`.github/workflows/site-checks.yml`).
