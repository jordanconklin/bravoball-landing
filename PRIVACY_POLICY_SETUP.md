# Legal pages: single source of truth

The BravoBall website holds the only maintained copy of BravoBall's legal documents.
The app links to these pages instead of shipping its own copies, so the app and the
website always show the same text.

| Page | URL | Content file |
|------|-----|--------------|
| Privacy Policy | https://www.bravoball.app/privacy | `public/privacy-policy.json` |
| Children's Privacy Notice | https://www.bravoball.app/privacy/children | `public/children-privacy-notice.json` |
| Terms of Service | https://www.bravoball.app/terms | `public/terms-of-service.json` |

All three pages are rendered by `LegalDocumentPage` in `src/components/PrivacyPolicy.tsx`,
which fetches the JSON file at runtime.

## Who links here

- **BravoBall app**: from the app update that removes the in-app copies, Profile → Privacy Policy /
  Terms of Service open these URLs. Older app versions still show their own built-in copy.
- **Parental consent emails** (COPPA "email plus"): the backend links parents to its
  `PRIVACY_POLICY_URL` setting; set it to `https://www.bravoball.app/privacy/children`.
  When it is unset, the backend falls back to its own copy at `/parental-consent/privacy`.

## Updating a document

1. Edit the matching JSON file in `public/`. Each file has:
   - `lastUpdated`: the date shown under the title. Change it whenever the text changes.
   - `sections`: a list of `{ id, title?, content, link? }`. `content` is plain text; blank
     lines (`\n\n`) start a new paragraph and lines starting with `•` show as bullets.
     Email addresses become `mailto:` links automatically. `link` adds a link to another
     page on this site (for example `{ "text": "Read the full Privacy Policy", "to": "/privacy" }`).
2. Check the page locally (`npm start`, then open `/privacy`, `/privacy/children`, `/terms`).
3. Open a PR. The site deploys from `main`, so the new text is live for the website and the
   app as soon as the PR is merged.

When a change in the app alters what data BravoBall collects, who it is shared with, or what
other players can see, update `public/privacy-policy.json` in the same release.

## API endpoint (legacy)

`server.js` still serves the privacy policy JSON at `/api/privacy-policy` for local use.
Nothing in the app reads it.
