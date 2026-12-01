# @rabbit-ui/desktop

Placeholder for the Electron app (milestone **M6**, epic [#7](https://github.com/pantalejmon/rabbit-ui/issues/7)).

Plan: the main process starts `@rabbit-ui/server` on a random localhost port with a per-session
token and loads the same UI build; connection secrets are stored with Electron `safeStorage`
(OS keychain).
