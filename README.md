# LectLive Score

Updated web app files are in `www/`.

- `www/index.html` — app layout and styles
- `www/app.js` — football scores, fixtures, results, news, navigation and local settings

The app uses ESPN's public soccer scoreboard/news endpoints. Availability and coverage are controlled by ESPN; the app displays an unavailable message rather than inventing scores. Match-centre content is informational and does not offer betting tips or payment-based predictions.

For Capacitor, set `webDir` to `www` and run `npx cap sync android` after copying these files.
