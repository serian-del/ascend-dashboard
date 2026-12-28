# Ascend

A personal dashboard that turns self-improvement into a game. Running, gym, recovery, habits and learning all feed one system of XP, levels, quests and badges. Underneath, it does the real work: daily readiness, training load, lift progress, nutrition targets, and study and reading progress.

Food is tracked but never earns XP, on purpose.

![Summary tab: the season drawn as a mountain ridge, with level, XP and today's plan](docs/summary.png)

Everything in this repo is a demo. The athlete is fictional, the data is generated, and the date is fixed so it always looks the same.

## Try it

**[Open the live demo](https://serian-del.github.io/ascend-dashboard/)**, or run it yourself:

```sh
git clone https://github.com/serian-del/ascend-dashboard.git
cd ascend-dashboard
npm start        # then open http://localhost:8080
```

There is no build step, so opening `index.html` directly works too. Log a study session or a workout and the XP, quests and charts update. Changes last until you reload.

## What it does

| Tab | What's there |
|---|---|
| **Summary** | Daily readiness from sleep, HRV and resting heart rate against a 30-day baseline, today's to-do list, weekly quests, streaks, badges |
| **Running** | A verdict on the latest run, acute and chronic load, plan versus actual, marathon prediction, route and per-kilometre splits |
| **Gym & body** | Free-text workout logging (`Squat 3x8 60kg`), lift progress, weight trend against a target band, progress photos |
| **Habits** | Habit tracking that retires a habit once it has stuck for 30 days, posture routine, month view |
| **Fuel** | One-tap meals, macro targets, a warning when weight drops too fast |
| **Mind** | Study and reading timers, lessons, book progress, a learning journal |

Tapping most numbers opens a sheet with what it means, how it's calculated, its history and what to do about it.

<table>
  <tr>
    <td><img src="docs/running.png" alt="Running tab: training load and weekly strain"></td>
    <td><img src="docs/run-detail.png" alt="Run detail: heart-rate zones and route"></td>
  </tr>
  <tr>
    <td><img src="docs/gym.png" alt="Gym tab: sessions and weekly split"></td>
    <td><img src="docs/mind.png" alt="Mind tab: reading progress"></td>
  </tr>
</table>

## How it works

The app is plain HTML, CSS and JavaScript with no framework and no runtime dependencies. All charts are hand-written SVG.

```
index.html          page structure
css/ascend.css      styles: structure first, then the look
js/app.js           data model, XP rules, rendering, logging, sync
demo/data.js        seeded generator for the fictional athlete
demo/platform.js    in-memory stand-in for the host platform
scripts/check.mjs   browser check and screenshots
```

- **One model, many views.** `model()` turns the raw log into runs, weeks, XP and streaks. Every panel renders from that result, so XP and badges are always worked out from the log and never stored.
- **The host is swappable.** The original runs as a private [Claude artifact](https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them), which supplies a database, file storage and Strava and Notion connectors through `window.claude`. `demo/platform.js` implements the same small interface in memory, so the app code is the same in both places.
- **Published formulas.** Race prediction uses Riegel's formula, VDOT uses Daniels and Gilbert's equations, one-rep max uses Epley, and load uses the acute-to-chronic ratio.

## How it was built

I decided what Ascend should track, used it for my own training and kept changing what didn't work. AI (Claude) wrote most of the code.

## Checks

```sh
npm install
npx playwright install chromium
npm test                 # opens every tab, logs entries, opens a run, checks phone width
npm run screenshots      # the same, and refreshes docs/
```

## Limits

- The demo has no backend. To track your own data you would need to replace `demo/platform.js` with a real one.
- Targets and guidance are written for one training plan. They are general information, not medical advice.
