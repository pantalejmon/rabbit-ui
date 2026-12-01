# Security policy

rabbit-ui holds credentials for message brokers, so we take reports seriously.

Please **do not open a public issue** for vulnerabilities. Report them privately via
[GitHub security advisories](https://github.com/pantalejmon/rabbit-ui/security/advisories/new).
You should get an answer within a week.

Until authentication lands (milestone M5), the server has no login. It binds to `127.0.0.1` by
default; exposing it to a network gives everyone who can reach it the configured broker access.
