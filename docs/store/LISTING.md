# Store listing

Text for APKPure (and Google Play), plus the images next to this file. `node scripts/store-assets.mjs`
renders the images again from `docs/screenshots/`.

## Short description (80 characters at most)

```text
Workouts that adapt to you every day, with a 3D coach and a private AI coach
```

## Full description (4,000 characters at most)

```text
Gradient Health is a personal trainer on your phone. It plans each workout around your goals, your equipment and the time you have, then adjusts as you go. A 3D coach shows every move. After each exercise, tell it how many more reps you could have done, and your next workout changes to match. Slept badly? Today gets a little lighter.

WORKOUTS MADE FOR YOU
• 10 minutes to an hour, 2 to 6 days a week, at home or at the gym
• No equipment? A chair, a wall and a towel are enough to start
• More reps, then more weight, then a harder move as you get stronger
• Easier days after a short night or a high resting heart rate
• 344 exercises, and plans that fit your goals, your weights, your age and your health
• Or build your own: pick from a list with a picture of every move, or start from Full body, Upper and lower, or Push, pull, legs
• Share a plan as a short code, and start a friend's plan by typing theirs

SEE EVERY MOVE DONE RIGHT
• A realistic athlete shows each exercise at the right tempo
• The working muscles light up, and you can see it from any angle

YOUR HEART RATE AS YOU TRAIN
• Connect a chest strap, or a watch that broadcasts over Bluetooth, and see your heart rate and zone on the workout screen

MORE THAN WORKOUTS
• Sleep, steps, heart rate, weight and more from Health Connect
• Runs, walks, hikes and rides with GPS, auto-pause and spoken splits
• Calories and macros by meal, with a barcode scanner, or just protein
• 64 badges as 3D medals to earn, open and share

A COACH THAT CAN ACT
Say "I only have 15 minutes" or "swap split squats" and the coach offers the change. You confirm it, and you can undo it. Ask about your sleep, your steps or your training too. It works right away with no AI. Add the AI that runs on your phone with a one-time download, and it still works offline. Or connect Claude with your own API key.

YOUR DATA STAYS WITH YOU
There's no account, no ads and no analytics. Your data stays on your phone unless you choose to send it.

Gradient Health gives general fitness guidance, not medical advice. If you have a health condition, check with your doctor before you start.

Needs Android 8.0 or newer. Health Connect features need Android 14 or newer.
```

## What's new (500 characters at most)

Paste this into the What's new field with each update. This is 1.17.0's. Each GitHub release carries
its own version's text at the end of its What's new, under "Short version, for a store's What's new
field". It comes from the `store` text of the version's entry in `src/data/changelog.js`
(`node scripts/release-notes.mjs --store` prints it).

```text
• A realistic athlete shows every exercise; drag to see it from any side
• Tell the coach "I only have 15 minutes" or "swap split squats" and it makes the change once you confirm
• Live heart rate and zone as you train, from a chest strap or a watch that broadcasts
• Plans that keep moving you on, with proper strength sessions and circuits
• A week of food at a glance, and photos behind your phone's lock
```

## Images

| File | Size | Use |
|---|---|---|
| `feature-graphic-1024x500.jpg` (or `.png`) | 1024 × 500 | Feature graphic / banner |
| `icon-512.png` (or `.jpg`) | 512 × 512, 24-bit PNG / JPEG | App icon (the app's own `docs/icon-512.png` has an alpha channel, which stores turn down) |
| `screenshots/jpg/01-adapts.jpg` … `05-medals.jpg` | 1080 × 1800, JPEG | Screenshots, in this order |
| `screenshots/1080x1800/` | 1080 × 1800, 24-bit PNG | The same five as PNG |
| `screenshots/480x800/` | 480 × 800, 24-bit PNG | The same five, for a store that wants exactly 480 × 800 |
| `promo-1080p.mp4` | 1920 × 1080, H.264, 33 s, no sound | Promo video (upload it to YouTube for a store that takes a link) |
| `promo-thumbnail-1280x720.jpg` | 1280 × 720, JPEG | The video's thumbnail |

None of these has an alpha channel. `node scripts/store-assets.mjs` renders the images and `node scripts/promo-video.mjs` the video (both from `docs/screenshots/` and the 3D renders `scripts/store-3d.mjs` makes).
