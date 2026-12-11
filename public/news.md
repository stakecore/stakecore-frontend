---
title: What's new
description: Dated announcements from StakeCore — software released, changes on the networks it runs, and incidents worth recording.
url: https://stakecore.org/news.md
dateModified: 2026-12-11
---

# What's new

Human URL: <https://stakecore.org/#/news>

## About this feed

Three kinds of post. **Release** — software StakeCore has built and published.
**Network** — a change on one of the networks it runs, such as a client
upgrade or a protocol change. **Incident** — something that went wrong, and
what was done about it. Every post is listed on this page, newest first.

## Flare validator restaked until November 2027

2026-12-11 · Network

StakeCore's Flare validator has started a new staking period, running from
11 December 2026 to 12 November 2027. Its own stake rises from 1,010,000 to
3,010,000 FLR, which triples its total capacity to 45,150,000 FLR, and the
validator fee drops from 50% to 22.5%. Delegations to the previous period
ended with it, so that FLR is unlocked again. To keep earning, delegate it to
the new period from the [Flare validator page](/flare/validator.md).

- <https://flare.space/dapp/p-chain-explorer/tx/qh75NnjVa4euEkBoZUCWjSDZKsfyHtFXn3p5K7e6HiTeVp5AC>

## Avalanche validators upgraded for Helicon

2026-09-13 · Network

StakeCore upgraded its Avalanche validators to AvalancheGo v1.15.0, the
release that schedules the Helicon network upgrade for activation on Mainnet
on 22 September 2026. The upgrade went smoothly, with negligible downtime, as
expected.

- <https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0>
- <https://build.avax.network/blog/helicon-upgrade>

## FAsset 3D Visualiser

2026-05-11 · Release

A live 3D view of Flare's FAsset protocol. Each agent backing FXRP is drawn
as a tunnel whose width is its total backing capacity, split between minted
backing and free capacity and coloured by the agent's status, with every mint
and redeem travelling through it as it happens. Every figure in the scene is
rendered live from protocol state, not from a snapshot. A second deployment
runs the same view against the Coston2 test network.

- <https://fasset.stakecore.org>
- <https://fasset-coston2.stakecore.org>

Both are client-rendered applications with no markdown mirror and no public
API — there is nothing there for an agent to read.

## Sitemap

Every page on this site is listed in [/sitemap.md](/sitemap.md).
