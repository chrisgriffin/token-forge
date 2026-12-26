# Releasing

A release publishes the `token-forge` package to the public npm registry, at a `vX.Y.Z` tag with a GitHub Release. **Nothing has been released yet:** see [The first release](#the-first-release).

## How a release happens

1. Work merges into `develop` through a pull request.
2. Every push to `develop` runs `release-pr.yml`. It works out the next version from the Conventional Commits since the last `vX.Y.Z` tag, updates `package.json` and `CHANGELOG.md`, and keeps one draft `release/next` pull request into `main` up to date.
3. The maintainer marks `release/next` ready, which runs its checks, and merges it into `main`. That merge is the release. A push to `develop` in between turns it back into a draft, to be marked ready again.
4. The merge runs `create-github-release.yml`. It tags `vX.Y.Z`, creates the GitHub Release from that version's `CHANGELOG.md` entry, and publishes to npm, all in one job.
5. `sync-main-to-develop.yml` puts `main` back into `develop`. When it cannot push the merge, it opens a `sync/main-to-develop-*` pull request instead.

All three files are thin stubs that call the shared release workflows in the public [chrisgriffin/workflows](https://github.com/chrisgriffin/workflows) repo. Those bring their own changelog tools, so this repo installs none.

## Versioning

- `feat` is a minor bump, and every other type is a patch.
- A `type!:` subject or a `BREAKING CHANGE:` footer is a major bump, or a minor one while the version is below `1.0.0`.
- To ship a higher version than the commits give, `1.0.0` included, set the repository's `RELEASE_AS` Actions variable to it.
- Never change `version` by hand, except in a hotfix.

## The first release

`package.json` says `"private": true`, which makes npm refuse to publish. The `release/next` pull request opens before the package is ready, so leave it as a draft until all of this is on `develop`:

1. The package does what the README says it will.
2. `"private": true` is gone from `package.json`, and so is the test in `test/package.test.mjs` that holds it there.
3. The README, this page and `CLAUDE.md` no longer say the package is unreleased, and the README says how to install the package.
4. A `feat` commit is in the history, so the first version is `0.1.0` and not `0.0.1`.
5. The name is still free: `npm view token-forge` answers 404. The first publish claims it.

Merging `release/next` before then creates a tag and a GitHub Release with no package behind them, and the publish step fails.

## Secrets

- `RELEASE_PR_TOKEN` pushes `release/next` and opens its pull request, and puts `main` back into `develop` after a release. GitHub starts no checks on a pull request opened with the built-in `GITHUB_TOKEN`.
- `NPM_TOKEN` publishes the package when npm does not accept the run's own sign-in, below. It is what publishes the first version, so it has to be allowed to create a new package.

## Signing in to npm

The publish signs in as the workflow run itself, through npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers), and no secret is stored. npm only takes that setting on a package that already exists, so the first version goes out another way:

- **While npm accepts stored tokens:** merge `release/next`. The job publishes with `NPM_TOKEN` and leaves a warning that trusted publishing was refused, which is expected this once.
- **After that:** npm [plans to stop accepting them](https://docs.npmjs.com/about-access-tokens#direct-publishing-is-being-deprecated) for a publish in January 2027. Sign in to npm on your own machine with two-factor authentication and run `npm publish` from the release commit. The job skips a version npm already has.

Then open the package's settings on npmjs.com and, under Trusted publishing, add a GitHub Actions publisher:

| Field                | Value                       |
| -------------------- | --------------------------- |
| Organization or user | `chrisgriffin`              |
| Repository           | `token-forge`               |
| Workflow filename    | `create-github-release.yml` |
| Environment name     | leave empty                 |
| Allowed actions      | turn on `npm publish`       |

A new setting expires unless a release uses it within 2 days, so add it just before merging the second release. A release whose run carries no "Trusted publishing" warning used it, and the `NPM_TOKEN` secret can go.

## Retry a failed publish

In the Actions tab, run Create GitHub Release from `main`. It publishes the version on `main` without making another release, and skips a version npm already has.

## Hotfixes

A hotfix is only a change the maintainer calls one. Branch off `main` as `hotfix/<name>` and open the pull request into `main`. Bump the patch version and add the `CHANGELOG.md` entry in that same pull request, because it never passes through `release-pr.yml`. Merging it runs steps 4 and 5 above.
