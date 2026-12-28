# DIMPLE — Liquid Tab Bar

> A liquid-glass floating tab bar with a dynamically sculpted SVG dip, damped spring-physics droplet, surface ripples, and drag-to-slide navigation.

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)

---

## Overview

DIMPLE showcases a frosted-glass five-tab navigation bar where a translucent jewel droplet settles into a live concave valley carved directly out of the bar's SVG path. Selecting or dragging across tabs launches the droplet with coupled spring physics, sends Gaussian ripples across the bar edge, shifts the ambient tint across the entire stage, and cross-fades a centered hero readout in both dark and light modes.

## Features

- **Dynamic SVG Dip & Specular Rim** — Samples the top bar edge every `2px` to compute a raised-cosine concave valley, applies it as a live SVG `clip-path` (`#dimple-clip`), and layers tinted outline, rim glow, and bottom caustic strokes synchronized to the active droplet position.
- **Coupled Spring-Physics Droplet** — A fixed-substep (`1/120s` max) damped harmonic spring solver drives horizontal travel, distance-scaled takeoff hop arcs, dip depression, and volume-preserving squash-and-stretch.
- **Propagating Surface Ripples** — Touchdowns, drags, and re-clicks emit localized Gaussian wave packets (`RIPPLE`) along the flat top edge with corner tapering so ripples dissolve smoothly before reaching the rounded end caps.
- **Pointer Drag-to-Slide & Five Tinted Tabs** — Drag seamlessly across `Home` (`#ffb238`), `Explore` (`#2dd88c`), `Inbox` (`#ff5e5b`), `Saved` (`#38bdf8`), and `Profile` (`#9b7bff`) past a `6px` threshold with pointer capture, or tap the active tab for a subtle water micro-bounce.
- **Dual-Layer Cross-Fade Hero Readout** — Updates the active tab's `01 / 05` tabular counter, heading, and subtitle through alternating blurred layers inside an `aria-live="polite"` tabpanel.
- **Dark/Light Themes & Reduced Motion** — Defaults to dark mode with a floating sun/moon toggle persisted in `localStorage` (`dimple-theme`), pre-paint theme initialization, cross-tab `storage` sync, and full `prefers-reduced-motion` support.

## Controls & Interactions

| Input / Control | Action |
| :--- | :--- |
| Click / tap any tab | Launches the droplet to that tab, morphs the concave dip, updates `--dimple-tint`, and cross-fades the hero panel |
| Re-click active tab | Triggers a tactile water micro-bounce and ripple around the current dip |
| Drag across the tab bar | Slides the droplet continuously with pointer capture and snaps to the nearest tab on release |
| `ArrowLeft` / `ArrowRight` | Cycles to the previous or next tab (wrapping around) and moves focus |
| `Home` / `End` | Jumps directly to the first (`Home`) or last (`Profile`) tab and moves focus |
| Theme toggle button (top-right) | Switches between dark and light themes and saves the preference to `localStorage` (`dimple-theme`) |

## Project Structure

```text
dimple-tab-bar/
├── index.html   # Pre-paint theme loader, dual-layer hero panel, SVG defs, and 5-tab bar markup
├── dimple.css   # Dark/light tokens, @property tint transitions, glass surface, droplet layers, and responsive rules
├── dimple.js    # Harmonic spring solver, SVG path & ripple builder, drag handler, and theme toggle
└── README.md    # Project documentation
```

## Getting Started

No build step or package installation required.

1. **Open directly**: Open `index.html` in any modern browser.
2. **Local server** (optional, from this folder):
   ```bash
   python -m http.server 8000
   ```
   Then open `http://localhost:8000`.

## Tech Stack

- **HTML5** — Semantic `<main>`, `<section>`, and `<nav>` landmarks, ARIA `role="tablist"` / `role="tab"` / `role="tabpanel"` wiring, inline SVG `<clipPath>` and linear gradients, and crisp vector icons.
- **CSS3** — `@property --dimple-tint` color interpolation, `color-mix()` glows and labels, `backdrop-filter` frosted glass, SVG `clip-path`, `@media (max-width: 520px)` mobile sizing, and `prefers-reduced-motion`.
- **JavaScript (ES6+)** — Custom damped harmonic spring solver (`requestAnimationFrame`), dynamic SVG path generation, Pointer Events with capture, `ResizeObserver`, `matchMedia`, and `localStorage` with cross-tab `storage` sync.
