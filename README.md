# Rep tracker

Phone app for door-to-door reps on a blitz trip. Plain HTML, CSS and JavaScript, with no build step.

- `index.html`, `style.css`: the page and its look
- `js/logic.js`: goal math, tap log, knocking time. No screen code. Tested in `test/`.
- `js/app.js`: the screens
- `js/content.js`: training tips
- `js/vendor/preact-htm.js`: htm 3.1.1 with Preact, copied in so the app has no build step

Run it with `npm start`, then open http://localhost:8080. Run the tests with `npm test`.

## Saving

- A rep's personal link is `/?r=<secret>`. It loads only that rep's name, commission per deal and trip. Without it, the app runs as a practice version that saves nothing and never loads `sync.js`, `api.js` or `config.js`.
- `js/sync.js` keeps the trip on the phone first and sends changes when there is a signal. `sw.js` opens the app with no signal.
- `manager.html` and `js/manager.js`: the password-protected page for reps, commission per deal and links.
- `supabase/migrations/`: the database. Tables are in a schema the web can't reach, and the app only calls the functions there.
- Keep rates private: never put a rate other than the $225 default in the code, and never copy the manager files to a public page.

`npm run try` runs all of it locally with a throwaway database.

`design/mockup.dc.html` is the approved mockup, kept for reference. The app doesn't use it.
