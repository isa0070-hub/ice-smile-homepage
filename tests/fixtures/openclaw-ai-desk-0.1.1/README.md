# Reviewed 0.1.1 runtime fixture

These three unchanged source files are the old package's `package.json`,
`src/transport.mjs` and `src/plugin.mjs`, taken from the reviewed 0.1.1 tree
`5b346b6cfc7f124d90abfe9b334feb26d975ba8b` (remote commit
`557c6fafb05f645cc4becc0bc720757eaed0b546`). The upgrade tests take the four
unchanged runtime files from the current package and verify every file against
the helper's exact 0.1.1 SHA-256 allowlist before using the fixture.

This is source data for isolated tests. It contains no account, token, model
response, customer conversation or host state. It is not a second installed
plugin or a network-connected test environment.
