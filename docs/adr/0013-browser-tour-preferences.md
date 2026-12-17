# ADR-0013 Browser-local tutorial preferences

Status — Accepted

Date — 2026-12-15

## Context

Ignition shows each supported page or action tutorial once per account in each browser or installed app. Users can replay the current tutorial. These preferences only control onboarding cues.

## Decision

Use browser-local preferences keyed by an opaque account scope, browser or installed-app context, and stable page or action ID. Mark a tutorial as shown when its first cue appears. Use a page key shared by record instances of the same page type. Keep New vehicle's action key separate from the Vehicles page key.

Store only identifiers needed to scope the preference and a shown flag. Credentials, session tokens, user profile fields, and form values stay out of tutorial storage. If storage is unavailable, keep the application usable and remember the offer in memory for the current visit.

## Consequences

People sharing a browser get separate tutorials after signing into their own accounts. Clearing site data lets the browser offer the tutorials again. Replay is available from the current supported page or form.

## Alternatives considered

- Server-side preferences would remember tours across devices and add API and database work for a local preference.
- Session-only preferences would allow offers to repeat after the browser session ends.
