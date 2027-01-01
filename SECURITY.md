# Security

Please report security problems privately through
[GitHub's security advisories](https://github.com/amr-hussain/focus-quest/security/advisories/new),
not as a public issue. Only the latest release gets fixes.

## What to expect from the app

- The server listens on `127.0.0.1` only, so other devices can't reach it.
- It refuses requests that come from other websites or unknown host names.
- It has no login. Any program running on your computer under any account can
  reach it, so don't expose the port through a proxy or tunnel.
- Your data is stored unencrypted in your user folder. The app sends nothing to
  the internet. Setup downloads Python packages from PyPI.
