# 30-day push-up tracker (push-ups and sit-ups)

## One-time InsForge setup
1. SQL editor: run `schema.sql` (fresh install). If you set up an older version before, run `migration-situps.sql` instead.
2. Storage: create a bucket named `videos` and make it public (videos play straight from its URL). Check the max upload size in storage settings.
3. Auth: turn on Google (and email if you want it). Add `http://localhost:3000` to the allowed redirect URLs.
4. Settings: copy the project admin API key into `INSFORGE_API_KEY` in `.env` (server only, for reminders).

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and fill it in
3. `npm start`, then open http://localhost:3000
4. Sign in, open Profile, and upload your videos with their exercise and rep counts

## How it works
- Two exercises. Push-ups: 25 morning + 25 evening (50 a day), which drives the 30-day challenge. Sit-ups: 15 + 15 (30 a day), tracked and ranked separately.
- Missed day = a strike. Two strikes restart the challenge. Seven completed days clear a strike.
- Press play on a video: the camera opens, counts your reps and scores them against the video. Those reps add to the day's total and records.
- Sit-ups: lie on your back with knees bent, camera at your side. Push-ups: camera at your side, whole body in frame.
- Tuning: `DOWN`/`UP` (push-ups) and `SIT_UP`/`SIT_DOWN` (sit-ups) near the top of `public/app.js`.
- Reminders: the server emails you at your reminder times if you are under 25 (morning) or 50 (evening) push-ups.

## Future development
- SMS reminders
- Other workouts
- Hosting online so reminders send even when the computer is off
