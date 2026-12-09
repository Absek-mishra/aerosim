# AeroSim — Formula One Aerodynamics Simulator

AeroSim is an interactive, education-first simulator that turns Formula
One aerodynamics from a page of equations into something you can see,
tune, and break. It combines a category-organized formula library, a
live physics-driven simulator, structured learning content, and a
feedback system into one Flask application — built as a portfolio
project demonstrating full-stack web development and applied physics.

**Live physics, not a black box.** Every number the Simulator shows is
computed from real, documented formulas (visible on the Formula &
Concepts page), not hardcoded or faked. The project is explicit about
what it is: a simplified, transparent educational model — not a CFD
replacement. See [Physics Model &amp; Limitations](#physics-model--limitations)
below.

---

## Pages

| Page | What it does |
|---|---|
| **Dashboard** | Landing page and navigation hub for the whole project |
| **Formula & Concepts** | 24 formulas across 5 categories (Aerodynamics, Fluid Mechanics, Vehicle Dynamics, Physics, Mathematics), organized behind a category-picker flow with a Difficulty filter, rather than one long scrolling list |
| **Simulator** | Live aerodynamic simulator — 6 adjustable parameters, real-time outputs, a plain-language explanation of *why* each change matters, a canvas visualization of the car (suspension travel + tyre contact patch respond to real downforce), and 4 performance graphs |
| **Learn** | 22 topics across 4 categories (Basics of Aerodynamics, Formula One Components, Vehicle Performance, Engineering Principles), same category-picker + Difficulty-filter pattern as Formula & Concepts, cross-linked to related formulas and simulator controls |
| **Feedback** | A real form (not a mockup) — validated client-side and server-side, stored in a SQLite database |
| **About** | Project background, tech stack, roadmap, and developer info |

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript (no framework — vanilla JS throughout) |
| Charts | [Chart.js](https://www.chartjs.org/) (Simulator performance graphs) |
| Backend | Python, [Flask](https://flask.palletsprojects.com/) |
| Reference data | JSON (`formulas.json`, `learn_data.json`, `about_data.json`, `sim_data.json`) |
| User-submitted data | SQLite (`feedback.db`) |

**Why JSON for some data and SQLite for other data:** formulas, learn
topics, and about-page content are static reference material that gets
hand-edited occasionally — a JSON file you can open and tweak directly.
Feedback is user-submitted, grows over time, and needs to be queried and
stored durably — a real use case for a database. Each is used where it
actually fits, rather than defaulting to one or the other everywhere.

---

## Project structure

```
AeroSim/
│
├── app.py                     Single Flask application — all routes + physics
├── requirements.txt           Python package dependencies (see below)
│
├── data/
│   ├── formulas.json          24 formulas/concepts (Formula & Concepts page)
│   ├── learn_data.json        22 topics (Learn page)
│   ├── about_data.json        About page content (roadmap, tech stack, developer info)
│   ├── sim_data.json          Simulator constants, parameter ranges, explanation text
│   └── feedback.db            SQLite database (created automatically on first run)
│
├── templates/
│   ├── dashboard.html
│   ├── index.html             Formula & Concepts page
│   ├── sim.html                Simulator page
│   ├── learn.html
│   ├── feedback.html
│   └── about.html
│
└── static/
    ├── css/
    │   ├── dashboard.css
    │   ├── style.css           Formula & Concepts
    │   ├── base.css            Shared shell: logo, top bar, nav, footer, background
    │   ├── sim.css
    │   ├── learn.css
    │   ├── feedback.css
    │   └── about.css
    └── js/
        ├── dashboard.js
        ├── script.js           Formula & Concepts
        ├── sim.js
        ├── airflow.js          Simulator airflow stage (canvas renderer)
        ├── track.js            Road background used on every page
        ├── learn.js
        ├── feedback.js
        └── about.js
```

---

## Routes

| Route | Page |
|---|---|
| `/` | Dashboard |
| `/formulas` | Formula & Concepts |
| `/simulator` | Simulator |
| `/learn` | Learn |
| `/feedback` | Feedback |
| `/about` | About |

Every page above also has one or more `/api/...` JSON endpoints backing
it (formula/topic data, simulation calculations, feedback submission,
learning-progress tracking) — see the route definitions in `app.py` for
the full list.

---

## Physics model & limitations

The Simulator's calculations are deliberately simplified so every number
can be traced back to a formula documented on the Formula & Concepts
page — not a CFD-accurate simulation, and not meant to be one.

- **Downforce / Drag** use the standard `F = ½ρv²A·C` aerodynamic force
  equation, with the coefficient built from wing-angle terms plus a
  ground-effect term that strengthens as ride height decreases.
- **Relative airflow speed** properly combines vehicle speed with the
  headwind/tailwind component of wind speed and direction (true vector
  addition along the car's direction of travel — not just simple
  addition).
- **Top speed** solves for the speed at which available engine power
  exactly balances aerodynamic drag power.
- **Cornering performance** combines mechanical tyre grip with the extra
  grip contributed by downforce, expressed in g.
- **Aerodynamic efficiency** is the downforce-to-drag (L/D) ratio.

All physical constants (air density, car mass, engine power, tyre
friction, wing/ground-effect coefficients) live in `data/sim_data.json`
under `"constants"` — tunable without touching any Python code.

---

## How to run

```bash
pip install -r requirements.txt --break-system-packages
python app.py
```

Then open **http://127.0.0.1:5000**.

(`--break-system-packages` is only needed on systems where pip refuses to
install outside a virtual environment — omit it if you're using a venv.)

---

## Version History

### v1.3.0 — Simulator redesign and one shared site design

- **New airflow stage** — a side-view F1 car drawn in canvas, driven by
  the same numbers the physics engine returns: wing angles tilt the real
  wing elements, ride height sets the floor-to-ground gap, relative
  airflow speed sets how fast the air and wheels move, and the force
  arrows, pressure shading and body squat scale with the computed
  downforce and drag. Air speeds up under the floor as the gap closes.
  It is an illustration of the model, not CFD, and the page says so
- **Layer toggles** — Airflow, Pressure and Forces can be switched on and
  off independently
- **Readout cards** — large live values with a count-up animation, a
  change badge and a small history graph for each output
- **Delta fix** — the percentage badge used to compare against the
  previous slider tick, so dragging speed up from near 0 km/h showed
  figures like 60388%. It now compares against where the adjustment
  started, and anything above 999% is capped
- **Control order fix** — sliders arrived in alphabetical order because
  Flask sorts JSON keys. They are now pinned and grouped as Aero setup,
  Running conditions and Atmosphere
- **Shared shell** — `static/css/base.css` is loaded last on all six
  pages and owns the logo, top bar, navigation, header strip, footer and
  road background, so the pages can no longer drift apart. The "current
  screen" caption was removed, and every page now shows the same version
- **Tests** — `test_physics.py` is unchanged and still passes; no physics
  or data files were modified

### v1.1 — Simulator engineering-credibility upgrade

Every change in this version was made to the **Simulator page only**
(`app.py`, `templates/sim.html`, `static/css/sim.css`, `static/js/sim.js`).
Dashboard, Formula & Concepts, Learn, Feedback, and About are **unchanged**
from v1.0.

- **Equation transparency panel** — a "Show formula" button on every
  output reveals the exact formula plus the real, live input values
  currently plugged into it, so every number can be checked by hand,
  not just trusted
- **Assumptions & Limitations** — an in-app disclosure of exactly what
  the physics model assumes (constant air density, linear wing
  response, no tyre degradation, etc.) and what it can't show you,
  instead of a generic disclaimer
- **Model confidence indicator** — flags when a parameter combination
  (extreme wing angles, very low ride height) pushes past where this
  simplified model's own assumptions hold up, and explains exactly why
  — deliberately does *not* penalize speed/wind, since nothing in
  those formulas actually degrades at their extremes
- **Sensitivity analysis** — shows how much each output would change
  if the parameter you just adjusted were nudged further, holding
  everything else fixed
- **Graph current-value markers** — every performance graph now marks
  exactly where your current setup sits on its curve
- **Save Setup / Compare** — save named parameter setups in the
  browser (no account needed) and compare two of them side by side,
  parameters and outputs, with automatic percentage deltas. Currently
  a strict two-setup (A/B) comparison — see Roadmap below
- **Output panel contrast fix** — labels/units were failing WCAG AA
  contrast (2.34:1); now pass at 4.62:1. Panels also gained a real
  shadow and a brighter border so they visually separate from the
  page background instead of blending into it

### v1.0 — Initial complete release

- All six pages built end-to-end: Dashboard, Formula & Concepts,
  Simulator, Learn, Feedback, About
- Category-organized browsing (Formula & Concepts + Learn) with a
  Difficulty filter and cross-page deep links
- Parameter-specific engineering explanations tied to whichever slider
  actually changed
- Canvas airflow visualization with a car silhouette, tyre contact
  patches, and suspension travel responding to real computed downforce
- SQLite-backed feedback system with full client- and server-side
  validation
- Unified carbon-black / racing-red visual identity across all six
  pages

---

## Roadmap

**Planned for future versions:**
- Extend Compare from a strict 2-setup A/B view to comparing 3 or more
  saved setups at once
- Air density, temperature, and humidity effects
- Suspension and tyre degradation modelling
- CFD-inspired airflow visualization
- Additional car models and circuits

---

## Author

Built by Abhishek as a self-directed full-stack portfolio project.
