# Security policy

Please **don't open a public issue** for security problems. Report them privately instead:
**[Report a vulnerability](https://github.com/carlos98-1/guitar-coach/security/advisories/new)**
(the *Security* tab → *Report a vulnerability*).

Say what you found, how to reproduce it and what it could affect.

## What's in scope

- The app (this repository, published at <https://carlos98-1.github.io/guitar-coach/>), especially
  how it keeps the GitHub token used for Gist sync.
- The search server in [`bridge/`](../bridge).

The app has no accounts or payments, and each person's data lives in their own browser and, if they
turn on sync, their own secret Gist. Only the latest version is supported.
