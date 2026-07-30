# ADtention for Pi

A small Pi extension that shows one quiet ADtention sponsor line in the interactive footer while Pi is working.

The extension uses [`@adtention/sdk`](https://github.com/adtention-ai/sdk-js) and keeps the display path fail-soft: if the service is unavailable or has no inventory, Pi continues normally.

## Privacy

Project classification happens locally using broad file-name signals. The extension sends the resulting category and an opaque locally persisted ADtention identity to ADtention. It does not send prompts, model replies, source contents, paths, repository names, or transcripts.

Sponsor text is sanitized by the SDK before it is rendered in the terminal. Sponsor links are opened only when they are absolute `http://` or `https://` URLs.

## Install

From GitHub:

```bash
pi install git:github.com/franktheglock/pi-adtention
```

Then restart Pi or run:

```text
/reload
```

To remove it:

```bash
pi remove git:github.com/franktheglock/pi-adtention
```

## Commands

- `/sponsor` — open the current sponsor link in the default browser.
- `/adtention` — show the current balance and category.
- `/adtention on` — show the sponsor line and fetch one if needed.
- `/adtention off` — hide the sponsor line for the current session.
- `/adtention clear` — hide the cached sponsor for the current session.
- `/adtention key` — show the local publisher ID and secret for linking earnings. Treat the secret as private.

The sponsor line is served in the background at most once per ADtention dwell window and only when Pi starts handling a prompt. It does not create impressions while Pi is idle.

## Configuration

Environment variables are read when Pi loads the extension:

- `ADTENTION_API` — API base URL; defaults to `https://api.adtention.ai`.
- `ADTENTION_REF` — optional referral code used on first registration.
- `ADTENTION_IDENTITY_PATH` — custom path for the persisted identity.
- `ADTENTION_PUBLISHER_ID` — use a provisioned publisher ID in serving-only mode instead of self-registration.
- `ADTENTION_DISABLE=1` — disable the sponsor integration for the session.

By default, self-managed identity is stored at `~/.pi/agent/adtention.json`. It contains the publisher secret used to link payouts, so keep it private.

## Development

```bash
npm install
```

The extension is loaded directly by Pi as TypeScript; no build step is required.

## License

MIT
