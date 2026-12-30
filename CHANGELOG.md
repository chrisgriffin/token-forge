# Changelog

## [0.2.1](https://github.com/chrisgriffin/token-forge/compare/v0.2.0...v0.2.1) (2026-12-29)

### Documentation

* **release:** stop crediting RELEASE_PR_TOKEN with the merge-back ([a86ecbd](https://github.com/chrisgriffin/token-forge/commit/a86ecbd7e852ff57f8ca43ff2376bd30ed09fcb2))

## [0.2.0](https://github.com/chrisgriffin/token-forge/compare/v0.1.1...v0.2.0) (2026-12-29)

### Features

* **build:** follow the machine's theme and reduced motion ([#24](https://github.com/chrisgriffin/token-forge/issues/24)) ([8fafa62](https://github.com/chrisgriffin/token-forge/commit/8fafa62c7c9f359c4bada0b20b53957c54f6868b))

### Bug Fixes

* **build:** refuse a reduced color, a transition that still moves, and a sync that drops a reduced value ([#24](https://github.com/chrisgriffin/token-forge/issues/24)) ([44e67b7](https://github.com/chrisgriffin/token-forge/commit/44e67b7fc0c4bebb127854381493f5e5f2a973e3))

### Documentation

* **spec:** Build CSS that follows the machine's theme and reduced motion ([248b412](https://github.com/chrisgriffin/token-forge/commit/248b412272818e1ffc55c9ee0ef7346cc0d5d18b))

### Code Refactoring

* **build:** one block helper, and keep reduced values in one place in the sync ([#24](https://github.com/chrisgriffin/token-forge/issues/24)) ([787dc80](https://github.com/chrisgriffin/token-forge/commit/787dc8081c6c65fcbbef15e0233308ba04b43d17))

### Build System

* **deps:** install the shared configs from npm as @chrisgriffinio/config ([#18](https://github.com/chrisgriffin/token-forge/issues/18)) ([dfc5934](https://github.com/chrisgriffin/token-forge/commit/dfc5934d686a3198135635beacfbe07ffbda635d))

## [0.1.1](https://github.com/chrisgriffin/token-forge/compare/v0.1.0...v0.1.1) (2026-12-28)

### Bug Fixes

* **package:** publish as @chrisgriffinio/token-forge ([#19](https://github.com/chrisgriffin/token-forge/issues/19)) ([4ccbde6](https://github.com/chrisgriffin/token-forge/commit/4ccbde67183a2a00567f428efc2361308001fe28))

### Code Refactoring

* **figma:** drop unread config, figma and isPercent from createContext's bag ([64e49b5](https://github.com/chrisgriffin/token-forge/commit/64e49b531ea22a01cc85b9020a492ac043d93b98))

## 0.1.0 (2026-12-26)

### Features

* **build:** build token files into CSS and a manifest ([d392f3a](https://github.com/chrisgriffin/token-forge/commit/d392f3a8dcf62b70324e45cee71191a43b1fba12))
* **figma:** read a Figma file into the token files ([f59ec71](https://github.com/chrisgriffin/token-forge/commit/f59ec71d6235bc8aad1c18f5a4149575e127f31d))

### Bug Fixes

* **build:** keep a faded gradient's kind and carry rem through an alias ([2587d55](https://github.com/chrisgriffin/token-forge/commit/2587d55eb85c1c949443ba8a6b6248d5c7f14795))
* **build:** keep rem on a fluid alias and compare a base value by structure ([0c50089](https://github.com/chrisgriffin/token-forge/commit/0c500891ea9187d7bc6db7b9d398daabef3cf57e))
* **figma:** compare again until changes in one snapshot settle ([5bc6895](https://github.com/chrisgriffin/token-forge/commit/5bc68957e193c628b72b3c35eb292e172366651c))
* **figma:** hold a second gradient name and a self-alias to the first name's value ([0f91400](https://github.com/chrisgriffin/token-forge/commit/0f9140060acf952d0357658359ddf36fd9121c71))
* **figma:** hold back an unknown Figma time, kebab ids, keep modes ([eb654d8](https://github.com/chrisgriffin/token-forge/commit/eb654d87fe7d254ddecaa935dabd78046c86876a))
* **figma:** keep a stop's fade when Figma edits another stop ([167a5b6](https://github.com/chrisgriffin/token-forge/commit/167a5b61df6b7a36c71ff8d4a7b4f8ca58607c6e))
* **figma:** let two names share a token when their values agree ([47f73c3](https://github.com/chrisgriffin/token-forge/commit/47f73c37bdddfae4855946f359f6eb2148f2286f))
* **figma:** read a gradient's opacity, and what a style draws ([#12](https://github.com/chrisgriffin/token-forge/issues/12)) ([bdfde71](https://github.com/chrisgriffin/token-forge/commit/bdfde7183c45ce8e85856df3d458011557f8e09f))

### Documentation

* **readme:** name the unused-code check CI also runs ([9c9271c](https://github.com/chrisgriffin/token-forge/commit/9c9271c0897365ff2928127503066058d0a246f0))
* **readme:** say how to use the package, and give it types ([14d3111](https://github.com/chrisgriffin/token-forge/commit/14d31113c7bcbe1e5c805b40faedc5fa02775a4c))
* **releasing:** cover a stale draft, 1.0.0 and hotfix versions ([b4561f8](https://github.com/chrisgriffin/token-forge/commit/b4561f86c370522a4933a8cd1fc10f7e2c638543))
* **releasing:** point at the shared workflow for how npm sign-in works ([#16](https://github.com/chrisgriffin/token-forge/issues/16)) ([02df05c](https://github.com/chrisgriffin/token-forge/commit/02df05c50f6e2f4e25cfdb937f114d153a6dfe4a))
* **releasing:** say how a release happens and what the first one needs ([8bec65c](https://github.com/chrisgriffin/token-forge/commit/8bec65cd7b176d3d8e870cb29673598aa1362577))
* say what the package will do and the repo's own rules ([d9cb7f8](https://github.com/chrisgriffin/token-forge/commit/d9cb7f8645719d7275f888e6045d924963c7020b))
* **spec:** a repo that checks its own pull requests ([04a4fcb](https://github.com/chrisgriffin/token-forge/commit/04a4fcb2ba66394e1ed12c48e0ddaf6ae0d100fc))
* **spec:** plan the Figma sync ([a7f7164](https://github.com/chrisgriffin/token-forge/commit/a7f71640adc578b37a5163694a14aaf5abb4285f))
* **spec:** plan the first publish ([c8b2be1](https://github.com/chrisgriffin/token-forge/commit/c8b2be18b8a5b7c7ddffca1d9406236ee06b3174))
* **spec:** plan the token build ([4e588c1](https://github.com/chrisgriffin/token-forge/commit/4e588c1249e84d310364c7f035bad7d1ce9d5158))
* **spec:** Publish token-forge to npm with trusted publishing ([1a6ac8a](https://github.com/chrisgriffin/token-forge/commit/1a6ac8aaaac8184852e48b2ce0474d3c994c023b))
* **spec:** tick the finished tasks ([c8a61d6](https://github.com/chrisgriffin/token-forge/commit/c8a61d613e87301b3e6fab4611b648c63fe90c7b))
* **spec:** tick the finished tasks ([26a8507](https://github.com/chrisgriffin/token-forge/commit/26a8507cf15eb0f25d6ab9cba4a91e71b9402a07))
* **spec:** token-forge releases the way design-delta does ([71050d6](https://github.com/chrisgriffin/token-forge/commit/71050d6d1b7b7af86655882225d9753e8a9f0893))
