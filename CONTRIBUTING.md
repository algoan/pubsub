# Contributing

We would love to have your contribute, thank you for that! 🎉

If you want to add missing APIs, or correct an issue, you will have to follow this list of instructions.

## Instructions

- Set up your local environment by forking the repository.
- When you are about to commit, [commitlint](https://github.com/conventional-changelog/commitlint) is running to check if your commit message respects [conventional commit](https://www.conventionalcommits.org/en/v1.0.0/).
- Write tests, there is a high coverage on the repository. Simply run `npm run cover` to generate a `coverage/` directory.
- Respect [coding style](#code-style). Run `npm run lint` to check if there are errors.
- Open a Pull Request where you describe the feature/issue you are about to publish.

## Code Style

This project uses [oxlint](https://oxc.rs/docs/guide/usage/linter) with [`@algoan/oxlint-config`](https://github.com/algoan/oxlint-config) to analyze the TypeScript code, and [oxfmt](https://oxc.rs/docs/guide/usage/formatter) to format it: run `npm run format`. Commits are linted too thanks to [commitlint](https://github.com/conventional-changelog/commitlint) and the [conventional commit format](https://conventionalcommits.org/).

## Dependency updates

Dependencies are updated by Renovate, and its security fixes are routed by CVSS: see [docs/RENOVATE.md](docs/RENOVATE.md).
