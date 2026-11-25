<!-- Open the pull request with this filled in, in the same call that creates it
     (never a placeholder body to edit later): the "Release-notes label" check
     reads the Label line below the moment the pull request opens. -->

## What


## Why

Closes #

## Kind

Visual: yes / no
Label (release notes): enhancement / change / bug / internal
Preview: https://pr-<number>-int-dev.mah-jong.workers.dev (live / not yet)

## Rules

Pages read: [I p.N] / [C p.N]. Rule documents changed (a PR in tslays/int-maj-rules; no book text here):

## Checks

- [ ] `npm test`
- [ ] `npm run typecheck`
- [ ] `npm run smoke` (only when `app/` changed)
- Tested tree: committed only / includes uncommitted work
