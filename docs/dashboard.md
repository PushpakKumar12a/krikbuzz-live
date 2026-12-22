# Dashboard data and navigation

The dashboard reads fixtures from `GET /api/matches`. It features a live fixture first, followed by a scheduled fixture or the first remaining match. The API supplies match status and overs per side. The dashboard omits start times, countdowns and scores when those fields are unavailable.

Schedule opens the searchable API match list. The Team menu and squad views use `GET /api/teams`. The light theme is the default. The Redux preference is saved in local storage under `krikbuzz-theme`.

## Account avatars

The navbar shows the signed-in user's avatar. Open it to see a larger version, view account details or log out. Boring Avatars renders the Beam design locally using the permanent user ID returned by signup or login. This gives existing users an avatar too. The same ID and palette reproduce the design without storing an image or sending personal details to an external service.

## Archive and external content

The Archive page, historical scorecards, statistics and video links use four curated international finals in [archive.ts](../frontend/src/features/dashboard/archive.ts). Each entry links to its ICC match report and video. The dashboard counts these cards in Matches and Results and labels them Archive. They never enter the live feed or the API fixture list.

When updating an entry, check the result and statistics against the linked report. The video preview uses the ICC page’s public preview image hosted on `images.icc-cricket.com`. Rankings, ICC news and video playback open on the ICC site. The four local country flag images come from [FlagCDN](https://flagcdn.com/).

## Verification

Run `bun run test:e2e` from `frontend/` for the desktop and mobile Playwright checks. The tests use mocked API responses. To check integration, run the API and frontend together, open the dashboard, choose View match, and compare both squads with the teams endpoint.
