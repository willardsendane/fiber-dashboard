# Rep tracker

Phone app for door-to-door reps on a blitz trip. Plain HTML, CSS and JavaScript, with no build step.

- `index.html`, `style.css`: the page and its look
- `js/logic.js`: goal math, tap log, knocking time. No screen code. Tested in `test/`.
- `js/app.js`: the screens
- `js/content.js`: training tips
- `js/vendor/preact-htm.js`: htm 3.1.1 with Preact, copied in so the app has no build step

Run it with `npm start`, then open http://localhost:8080. Run the tests with `npm test`.

**Nothing is stored.** Everything lives in one `state` object in memory, so a refresh starts over.
Each tap is already a small record (`type`, `at`, `day`), which is the row to save when a database is added.

`design/mockup.dc.html` is the approved mockup, kept for reference. The app doesn't use it.
