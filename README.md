# cardioclowns.com
Cardio Clowns App
David Nguyen

## Download attribution

Every App Store link on this site is built by [`appstore.js`](appstore.js) so it
carries campaign attribution (`pt` = provider token, `ct` = campaign name).
Without those parameters App Store Connect files every web-driven download under
one anonymous "Web Referrer" bucket, and adding them later does not backfill the
history — so the plumbing is in place before launch and only the placeholders
need swapping.

### At launch — flip one boolean

```js
var LAUNCHED = true;   // appstore.js
```

Deploy. That is the entire launch-day procedure, and it is deliberately the
entire procedure: launch day is when there is least attention to spare for a
checklist, so everything else happens at runtime from that flag.

What the flag does on its own:

- both homepage `<span class="cc-cta cc-cta-soon">` placeholders become real
  `<a>` download buttons, campaign-tagged href filled in, styling switched from
  "not clickable yet" to clickable
- the button label swaps from "Coming soon to the App Store" to "Download on the
  App Store" **in the visitor's language** — both strings ship in the markup and
  in all 43 translation files, so the swap needs no fetch and no re-render
- the Smart App Banner picks up its `affiliate-data`, on every page
- `/press` links start reporting per outlet (see below)

The CTA stays a `<span>` until then on purpose: it is not a link, not focusable,
and cannot be mistaken for one by keyboard or screen reader.

### Two tokens — one before, one only after

| File | Placeholder | When | Where to find it |
| --- | --- | --- | --- |
| `appstore.js` | `APP_STORE_ID` | done | App Store Connect → App Information → Apple ID — *already set* |
| `analytics.js` | `CF_BEACON_TOKEN` | **before** | Cloudflare → Web Analytics → add cardioclowns.com → copy token |
| `appstore.js` | `PROVIDER_TOKEN` | **only after** | App Store Connect → Analytics → Acquisition → Campaigns → create a link, copy its `pt=` |

`PROVIDER_TOKEN` cannot be filled in ahead of time, and this is worth knowing
before launch morning rather than during it. App Store Connect answers *"This
app is currently unavailable for Analytics"* until the app has actually been
released — and the campaign-link generator that mints `pt` lives inside App
Analytics. The token does not exist until after the moment it is meant to
measure. So it is not a launch blocker; it is the first thing to do once the app
is live, and `launch-readiness` reports it as `now` rather than failing on it.

Every install before it is set reports as an anonymous "Web Referrer" and never
backfills, so "once live" means that day, not that month.

A missing `PROVIDER_TOKEN` never breaks a download — analytics is not worth a
broken link — so links keep working and the loss is silent. That is why
`appstore.js` warns in the console when it is live and unattributed.

Until `CF_BEACON_TOKEN` is a real 32-character token, the site makes no
third-party requests at all. That one *is* obtainable today, so flipping
`LAUNCHED` without it fails the launch gate.

### Press links and `?c=`

Press pitches link to `/press/?c=<token>`, one token per outlet, so an install
traces back to the outlet that ran the link rather than to "the press page".
`CCStore.campaign('web_press')` folds the token into the campaign name —
`web_press_en_macstories`. Without it all 113 pitches report as a single number,
which answers "did press work" but never "which pitch worked".

The homepage reads `?c=` too, because the "try it with your audience" wave sends
creators to `cardioclowns.com/?c=<token>` rather than to a press kit — asking
someone to *try* the app and landing them on a page written for journalists is a
worse first click. Same mechanism, campaign `web_home_<token>`.

Reading `?c=` is opt-in per page, and `/join` must never opt in: there `?c=` is
the six-character group invite code, and folding that into a campaign name would
mint an App Store Connect campaign per group ever created and publish private
invite codes into a dashboard. `tests/appstore.test.js` enforces this — for the
homepage and press page it checks they *do* read the token, and for `/join` that
it never can.

The accepted residual risk on the homepage: an invite URL edited by hand until
it loses its `/join` path would mint a campaign named after a group code. The
app only ever generates `/join/CODE`, and the cost is one stray row in ASC —
cheaper than leaving every creator link unattributed. Press tokens and invite
codes cannot be told apart by shape (`baxter` is a valid token *and* a valid
six-character code), so this is a judgement call rather than something a
validator could settle.

The token is whitelisted to `[a-z0-9_]{1,30}` rather than escaped, because it
ends up inside the Smart App Banner's comma-separated `content` attribute, where
a comma injects a *new field* (`app-argument=`) rather than corrupting a name.
Anything else is dropped whole — reporting a mangled link as plain `web_press`
is honest, while a scrubbed lookalike would be a confident wrong answer. The
token list lives in `outreach.json` in the app repo, and `scripts/outreach.py`
refuses to render a pitch whose token this site would drop.

### Campaign names

Keep these strings stable; App Store Connect groups on the exact value.

| `ct` | Where |
| --- | --- |
| `web_home` | Homepage download buttons |
| `web_join_invite` | `/join` opened from a real invite link (has a group code) |
| `web_join_direct` | `/join` opened without a code |
| `web_press` | Press kit |
| `ig_bio` | Instagram profile link |
| `tiktok_bio` | TikTok profile link |
| `yt_desc` | YouTube description links |

Anything published anywhere else should get its own name rather than reusing one
of these — a campaign that can't be told apart from another isn't measurable.

## Tests

```
node tests/run.js                        # everything
node tests/launch-readiness.test.js      # run this right after flipping LAUNCHED
```

No dependencies and no package.json — plain Node against the checked-in files.
Each suite is standalone and exits non-zero on failure.

| Suite | What it protects |
| --- | --- |
| `press-locales` | `?m=` locale wiring across i18n copy, `MARKETS` and `media.js` |
| `appstore` | campaign attribution: `?c=` tokens, `pt`/`ct`, banner injection, the `/join` collision — and that flipping `LAUNCHED` really does produce a working, translated, tagged download button |
| `analytics` | the beacon's first real execution: token gate, opt-out signals, per-page coverage |
| `launch-readiness` | what is left before the flip — green and quiet today, red the moment `LAUNCHED` flips with anything unfinished |
| `join` | the invite page itself, driven by real URLs: which codes it accepts, the campaign split, the sender's language in all 44, the copy button, and that a crafted invite link cannot inject Smart App Banner fields |
| `invite-contract` | the invite contract with the iOS app — code alphabet, languages, bundle ids, entitlements and the AASA file, checked against the app's own source |
| `flag-font` | that every country flag on the site is one the bundled Twemoji subset can draw, and that the page showing it loads that font — Windows renders any flag it lacks as two plain letters |

The common thread is that all seven cover failures with no runtime symptom. The
press page falls back to English on an unknown `?m=`; a link with no `pt` still
downloads the app; an unset beacon token just counts nothing; an invite link the
app parses differently still renders a page; a flag with no glyph quietly turns
into "US". Every one of them looks exactly like success.

### press-locales

It checks that the press page's locale wiring is consistent across the three
places a language has to be registered: `press/i18n/*.json` (the copy),
`MARKETS` in `press/index.html` (the `?m=` codes), and `LANG_ASSETS` in
`media.js` (the screenshot and video folders).

Worth running because none of these failures surface at runtime. `?m=` falls
back to English on an unknown code **by design**, so that a junk URL still
renders a working page — which also means a half-registered language looks
identical to a correct one. Tamil shipped with copy at `press/i18n/ta.json` and
screenshots at `media/shots/ta-IN/` but no `MARKETS` entry, so
`/press?m=ta` quietly served English for weeks. Nothing threw and nothing 404'd.

The same gap caught Catalan, which cannot use `ca` because Canada owns that
code — hence the `cat` alias.

### join and invite-contract

`/join` is the only page here a stranger reaches by accident: it arrives in a
text message, is opened once on a phone, and either produces an install or
doesn't. Everything it does comes out of the URL it was opened with — the group
code, the sender's language, the campaign split — and that URL is a string the
sender can edit before pressing send.

`join.test.js` drives the page's own two inline scripts with real URLs and reads
what they wrote. The scripts parse the URL independently (one for the Smart App
Banner campaign, one for the page), so it also checks the two against each
other: a banner reporting `web_join_invite` while the page shows "ask your
friend for the code" is an attribution number that has quietly stopped matching
what the visitor saw.

`invite-contract.test.js` covers the seam this repo shares with the app repo,
where the same invite link is built and parsed by code in another language:

| Both sides have to agree on | Or else |
| --- | --- |
| the code alphabet and length | the page shows a code the app cannot join with |
| the language list | someone invited in Japanese lands on an English page |
| the App Clip bundle id | the invite offers a clip that isn't this app's |
| the AASA appIDs, paths and domain | every invite opens Safari instead of the app, forever |

The app half is read out of the app's own source — `InviteLink.swift`,
`Localization.swift`, the entitlements, `project.pbxproj` — rather than copied
here, so the file cannot drift into agreeing with a stale copy of itself. It
looks for the app checkout at `../cardioclowns2` or `$CC_APP_REPO`; without one
those checks are reported as skipped rather than failed, so a machine with only
the website still gets a green suite it can trust.

## Analytics

[`analytics.js`](analytics.js) adds cookieless page-view counting (Cloudflare Web
Analytics). It exists because `/join` is where invite links land for people who
don't have the app yet, and that step of the referral funnel was previously
invisible. It sets no cookies, uses no browser storage or cross-site
identifiers, and honours Do Not Track. The privacy policy describes it under
"This website".

Opt-out is read in every spelling that ships: `navigator.doNotTrack` as `'1'`
(Chrome, Firefox) or `'yes'` (Safari, older Firefox), `window.doNotTrack`,
`navigator.msDoNotTrack`, and Global Privacy Control — which is the signal
browsers actually still send, and the one that carries legal weight under CCPA.
Reading only `navigator.doNotTrack === '1'` would have counted people who did
opt out, while the policy said otherwise.

Because the file is inert until the token is filled in, its entire body first
executes for real on launch day. `tests/analytics.test.js` runs that path now
instead — patching in a valid token to check the beacon's shape, and patching in
each opt-out signal to check it stays silent.

## /stats — the private app dashboard

[`stats/index.html`](stats/index.html) is the same analytics the phone's hidden
Debug menu shows, on the web: engagement, the money funnel, the referral loop,
groups and geography, build adoption, permissions and the degraded paths. It
reads the app's own `AnalyticsEvent` records live from the CloudKit **public**
database over CloudKit Web Services and does every aggregation in the browser —
no server, no export step, no third-party analytics vendor, and every number is
a transcription of the reader of the same name in `AnalyticsManager.swift`.

It is not linked from anywhere, carries `noindex`, and is disallowed in
[`robots.txt`](robots.txt).

### The Ratings tab

The one tab that does not come entirely from CloudKit. The **ask** does — the
app logs `cta_tap` / `review_prompted` the instant `ReviewPrompter` decides to
call `requestReview()`, and `review_prompt_blocked` with the gate that stopped
it — but the outcome does not exist in the event stream, and cannot:

- **Displayed** is never reported. `requestReview()` has no completion handler,
  iOS alone decides whether to draw the sheet, it never draws one in a
  TestFlight build, and it stops after three per person per 365 days. The ask
  is an upper bound on a display and there is no better number.
- **Reviewed** shows up only as the public rating count going up, unattributed.
- **Declined** is never reported at any granularity.

So the store side arrives in two pieces:

- **Written reviews** are swept live from Apple's legacy per-country RSS, the
  same host the Featuring tab's chart scan uses and one of the few Apple
  endpoints that still answers a cross-origin `fetch`.
- **Star-only ratings** — what most people leave after a prompt — are only in
  the iTunes lookup API, and that endpoint **withholds
  `Access-Control-Allow-Origin` when the request carries a browser
  User-Agent**, so no page can read it. `scripts/store_ratings.py` in the app
  repo reads it from outside a browser and writes `stats/ratings.json` here;
  the tab loads that file if it exists and says so plainly if it doesn't. Run
  the script and commit the file to move those numbers.

Two device ids (the fastlane screenshot runner and the developer's own phone)
write real events into production and are excluded on this tab only — between
them they hold every ask past the third, which would otherwise make Apple's
ceiling look like something users are hitting.

### The Mentions tab

Pages that link to cardioclowns.com, link to the app on the App Store, or say
"Cardio Clowns". Nothing on it comes from CloudKit or is read live, so it
renders even when CloudKit can't be reached.

The places that know won't answer a browser: DuckDuckGo, Google News, Reddit
and GDELT send no `Access-Control-Allow-Origin`, and Bluesky's search wants a
login (only Hacker News, Lemmy and Mastodon do answer). A search result is also
only a claim — search engines ignore quotes and match text they indexed weeks
ago. So `scripts/web_mentions.py` in the app repo sweeps from outside a
browser, **opens every page a search engine offered**, records what is really
on it — a link to the site, a link to the listing, the name — and writes
`stats/mentions.json` here. Run it and commit the file to move the list.

- **The file is a log.** A page keeps the day it was first seen across runs,
  and one a search stopped returning is kept with the day it was last seen.
  Search results rotate; without this, "new this week" would mean nothing.
- **Our own pages** — the site, the App Store listing, the GitHub repo, our
  profiles — match every query. They are counted, never listed.
- **Same name, not us.** Pages that really do say "cardio clowns" about
  something else go in the script's `NOT_US` list with a reason, which sets
  them aside and keeps them from coming back as new.
- **Unconfirmed** means a search matched a page the script could not open (a
  403, a paywall, a Google News link that would not unwrap). It stays listed,
  marked as such.

What it can't see is stated on the tab too: Instagram, TikTok, X, Facebook and
Threads can't be searched without an account; invites shared in group chats
never reach a search engine (the Growth tab's referral loop measures those);
and a listed page may send nobody.

### First run

Open `/stats/` and fill in the one-time form:

1. **CloudKit API token** — CloudKit Console → the container → **switch the
   environment control beside the container name to the environment you want**
   → *Tokens & Keys* → **Add token**. Tokens are scoped to the environment they
   were created in: a Development token used against Production returns a flat
   `AUTHENTICATION_FAILED`, indistinguishable from a wrong token. Setting
   *Allowed Origins* to `cardioclowns.com` is worth doing — it makes the token
   useless anywhere but this page.
2. **Container** — pre-filled with `iCloud.com.davidnguyen.CardioClowns`.
3. **Environment** — *production* for App Store and TestFlight builds,
   *development* for debug builds run from Xcode.
4. **A password.**

After that the header carries a Production/Development switch, and the config
holds **one token per environment**, so switching never asks for a token you
already saved. The first time you switch to an environment with no token, the
page asks for that one token inline and remembers it. ⚙ shows both slots (each
masked to its last few characters) and takes a replacement for either.

No settings change re-prompts for the password: the key derived at unlock is
kept in memory for the life of the tab as a non-extractable `CryptoKey`, and
re-sealing reuses it with a fresh IV. Closing the tab drops it.

The token is encrypted with that password (AES-GCM, 600,000-round PBKDF2, random
salt and IV) before it is written to this browser's `localStorage`. The derived
key is never stored, so a reload asks for the password again. Nothing but the
CloudKit API ever receives the token.

### Using it on a second device

Either repeat the setup, or export the sealed config once (⚙ → *Export sealed
config…*), save the downloaded file as `stats/config.enc` and commit it. When
that file exists, every device only needs the password — the file itself is
ciphertext, so publishing it exposes nothing without the passphrase.

### If it can't read CloudKit

The error is shown in place. The two worth knowing:

- **401 / 403** — the API token was deleted or belongs to another container.
- **"clientTimestamp isn't queryable/sortable"** — the index is missing in that
  environment. Add it in the CloudKit Console and deploy the schema.

An empty dashboard usually means the wrong environment, not missing data.
