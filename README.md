# [Tibo Time](https://sidiment.github.io/Tibo-Clock/)

Tibo Time is a free Codex reset tracker and shared study room. [Open Tibo Time](https://sidiment.github.io/Tibo-Clock/) in a browser. No installation is needed.

## When is the next Codex reset?

The tracker follows public updates from [Tibo on X](https://x.com/thsottiaux). Check the original posts and timestamps alongside the reset estimate. “Anytime” means there is no confirmed time yet. Individual accounts can reset at different times. Check [your Codex usage](https://chatgpt.com/codex/settings/usage) for your own account.

## Tea Time

[Join the Tea Time study room](https://sidiment.github.io/Tibo-Clock/#tea) to work alongside other people. Pick a timer length, start a Pomodoro session or put on lo-fi. Focus mode keeps the room quiet. You can open the optional chat whenever you want.

### Your desk

Open your nickname to see **My stats**, share today or yesterday, or save your **Year in review**. Room time includes connected time. Only a running work timer earns focus time. The daily cutoff is midnight in Los Angeles. Your personal history may include older or offline time that does not count toward public scores.

Guests get a numbered nickname without signing up. Verified totals are stored under a random ID. Guest history is tied to this browser, so clearing site data can disconnect you from it. Open **My stats** to hide your name and scores from all boards. Visitors using Do Not Track, Global Privacy Control or the usage opt-out can browse public boards while keeping guest records on their device.

**Sign in** offers Google when configured. Existing key holders can still use **Use a saved key**. Keep the original key private. A Google sign-in and a previous key are separate accounts. Moving verified guest time is optional. When dates overlap, each daily metric takes the larger value.

A reload in the same tab keeps the timer deadline or paused time and tries to resume previously playing built-in audio. If the browser needs a tap, select **Resume**. External players use their own playback rules. Personal time updates in seconds. A visible timer sends its first progress after about five seconds, then about every 30 seconds and when paused or completed. The leaderboard shows verified progress.

### Room leaderboard

On desktop, **Today** appears beside the classroom. It lists everyone who visited today and shares their activity, including guests. A visit shows **0m** until a work timer earns verified focus time and a rank. The green **You** row stays visible as you scroll. The player shows how many people are online right now.

Switch to **All time** for lifetime focus or open **Daily winners** for past first-place finishes. Select **Leaderboard** to see the full list and yesterday's results. Smaller screens keep a compact leaderboard button. Focus mode hides the leaderboard on every screen. Days with no scores are skipped. Exact ties for the daily winner use alphabetical nickname order. People who choose to hide their scores are removed from the public results, including past days.

### Tests

Run `node --test tests/*` with Node.js 24 to check study timing, account isolation, rankings, guest migration, yearly summaries and sharing. The tests use in-memory databases and do not change production data.

Created by [@TobyZhao999](https://x.com/TobyZhao999). Tibo Time is an independent community project, unaffiliated with OpenAI.
