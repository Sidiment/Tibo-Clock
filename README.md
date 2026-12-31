# [Tibo Time](https://sidiment.github.io/Tibo-Clock/)

Tibo Time is a free Codex reset tracker and shared study room. [Open Tibo Time](https://sidiment.github.io/Tibo-Clock/) in a browser. No installation is needed.

## When is the next Codex reset?

The tracker follows public updates from [Tibo on X](https://x.com/thsottiaux). Check the original posts and timestamps alongside the reset estimate. “Anytime” means there is no confirmed time yet. Individual accounts can reset at different times. Check [your Codex usage](https://chatgpt.com/codex/settings/usage) for your own account.

## Reset polls

A reset timing hint from Tibo opens a poll between the clock and the classroom. The source text and timestamp link to the post. The poll disappears when the event ends. A separate weekly prediction is available only during active events, and carries votes across events in the same Pacific week. Focus mode hides the ballot and pauses its updates.

The top clock follows the announcement or, for an uncertain hint, shows a clearly labeled estimate or the beginning of a possible window. For the December 30 “Not today” post, “Tomorrow?” uses two unconfirmed guesses, noon and 4 PM Pacific on December 31. The second vote is independent of the date vote. The leading time drives the countdown, with ties going to the earlier time. Voting closes at noon Pacific. After noon, the clock follows the remaining guess until 4 PM. A timed announcement takes precedence. The clock reads “ANYTIME” when there is no future time to count down to. You can still choose 5h, Weekly or Timer at any time.

The Worker checks post text, reply context and existing classifier scores when available. A denial such as “Not today” can prompt “Tomorrow?” without promising a reset. Changed votes replace earlier ones. A leading prediction sets a community window. If there is no leader, two or more distinct public chat participants can tip the estimate. The chat check runs locally on the Worker. An announced time stays fixed while people guess whether their own reset will arrive early, on time or late.

The Worker serves these polls at `/watch` and creates its own D1 tables on first use. The original rollout poll at `/poll` and the study timer have separate state. Deploy the compatible Worker before updating the frontend.

## Tea Time

[Join the Tea Time study room](https://sidiment.github.io/Tibo-Clock/#tea) to work alongside other people. Pick a timer length, start a Pomodoro session or put on lo-fi. Focus mode keeps the room quiet. You can open the optional chat whenever you want.

### Your desk

Open your nickname to see **My stats**, share today or yesterday, or save your **Year in review**. Room time includes connected time. Only a running work timer earns focus time. The daily cutoff is midnight in Los Angeles. Your personal history may include older or offline time that does not count toward public scores.

Guests get a numbered nickname without signing up. Verified totals are stored under a random ID. Guest history is tied to this browser, so clearing site data can disconnect you from it. Open **My stats** to hide your name and scores from all boards. Visitors using Do Not Track, Global Privacy Control or the usage opt-out can browse public boards while keeping guest records on their device.

**Sign in** offers Google when configured. Existing key holders can still use **Use a saved key**. Keep the original key private. A Google sign-in and a previous key are separate accounts. Moving verified guest time is optional. When dates overlap, each daily metric takes the larger value.

#### Google sign-in configuration

Create an external [Google Web application](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) for Tibo Time. Use `https://sidiment.github.io` as the authorized JavaScript origin. The popup uses a JavaScript callback and needs no redirect URI. Use only the basic sign-in scopes.

Set the public Web client ID in the **tibo-time** Worker's text variable `GOOGLE_CLIENT_ID`. The Worker only returns that ID when a guest opens **Sign in** and requests a one-time challenge. Never add the client secret or a credentials file. If this variable is absent, guests and saved keys still work.

Run `node --test tests/*` with Node.js 24. Google responses in the tests are simulated. Deploy the Worker with its existing D1 binding and schedules before updating Pages. The GitHub Pages workflow only publishes the frontend. Verify a real sign-in at the authorized origin, then check that a reload preserves the account and signing out returns to the guest desk. To disable new Google sign-ins, remove the variable and deploy the Worker again.

A reload in the same tab keeps the timer deadline or paused time and tries to resume previously playing built-in audio. If the browser needs a tap, select **Resume**. External players use their own playback rules. Personal time updates in seconds.

### Room leaderboard

On desktop, **Today** appears beside the classroom. It lists visitors who share their activity, including guests. **In room** counts connected time and determines rank, even without a timer. **Focus** shows time spent running a work timer. Both clocks update every second while active, estimating elapsed time between server updates. The server verifies totals and assigns ranks. Overlapping tabs count once.

The green **You** row stays visible as you scroll. The player shows how many people are online right now. Select **Leaderboard** to see the full list and yesterday’s results. Smaller screens keep a compact leaderboard button. Focus mode hides the leaderboard on every screen.

Switch to **All time** for lifetime room and focus totals or open **Daily winners** to see who spent the most time in the room each day. Days with no scores are skipped. Exact ties for the daily winner use alphabetical nickname order. People who choose to hide their scores are removed from the public results, including past days.

### Tests

Run `node --test tests/*` with Node.js 24 to check study timing, account isolation, rankings, guest migration, yearly summaries and sharing. The tests use in-memory databases and do not change production data.

Created by [@TobyZhao999](https://x.com/TobyZhao999). Tibo Time is an independent community project, unaffiliated with OpenAI.
