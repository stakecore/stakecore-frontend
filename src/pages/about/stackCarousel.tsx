import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { useMarquee } from '~/utils/useMarquee'
import { STACK_LOGOS } from './stackLogos'
import './stackCarousel.scss'

// The tech-stack marquee on the about page: what we run, grouped by the job
// each thing does. Static content, so it shares the scroll loop with the
// hero activity feed (useMarquee) but none of its data handling.
//
// Two rules govern what may be added here:
//
//   • Only software we actually run. This sits under a heading that sells
//     the cluster; a logo here is a claim about production, not a wish list.
//   • The groups are the point. A flat row of twenty-seven logos says nothing —
//     "HAProxy balances internally, Traefik publishes outward" is the
//     information, and the group label is what carries it.

export interface StackItem {
  name: string
  /** Key into STACK_LOGOS. Omitted for brands set as type — see below. */
  slug?: string
}

export interface StackGroup {
  label: string
  items: StackItem[]
}

// HAProxy carries no `slug` deliberately: the only SVG it publishes is a
// fine-stroked 64px drawing whose lines fall below a pixel at glyph size, and
// its own branding is a wordmark anyway, so setting it as type is the
// faithful treatment rather than a fallback. QuestDB and restic are set as type
// too, for now: Simple Icons carries neither, and a vendor mark has to be
// checked at 26px before it goes into EXTRA in scripts/gen-stack-logos.mjs.
// CrowdSec is type for good rather than for now: its mark is three llamas told
// apart only by colour, and flattened to one tint at 26px they fuse into a
// blob. Everything else has a mark — including Loki, whose glyph comes from
// Grafana rather than Simple Icons (see scripts/gen-stack-logos.mjs).

// Top row: what runs the workloads and moves traffic to them.
const RUNTIME_GROUPS: StackGroup[] = [
  {
    label: 'Orchestration & secrets',
    items: [
      { name: 'Nomad', slug: 'nomad' },
      { name: 'Consul', slug: 'consul' },
      { name: 'Vault', slug: 'vault' },
    ],
  },
  {
    // Second, not last: state is part of what the cluster runs, and reads
    // better beside the scheduler than tacked on after the observability
    // stack. Ordered durable-first: PostgreSQL is what is still there after a
    // restart, Redis is the read cache in front of it — this site polls every
    // 10–30s (REFRESH_QUERY_*_MS in constants.ts), and the cache is why that
    // does not reach the database every time.
    //
    // Redis is here rather than under Orchestration because it holds the
    // answers, even if only briefly. That is the Telegram test applied the
    // other way round: Telegram moves a signal without keeping it, so it is
    // not Observability; Redis keeps one without moving it, so it is Data.
    label: 'Data',
    items: [
      { name: 'PostgreSQL', slug: 'postgresql' },
      // Durable too, so before Redis: the time-series store price-sources
      // writes every exchange trade into, and the price providers refit from.
      // PostgreSQL holds the chain's answers; QuestDB holds the market's.
      { name: 'QuestDB' },
      { name: 'Redis', slug: 'redis' },
    ],
  },
  {
    // Ordered outside-in, matching the prose above the carousel: between the
    // sites, then inside the cluster. Split from the public edge below rather
    // than filed with it under one networking label — the boundary between
    // what only the cluster can reach and what anyone can is the information
    // here, and a label spanning both erases exactly that.
    label: 'Private network',
    items: [
      { name: 'WireGuard', slug: 'wireguard' },
      { name: 'HAProxy' },
    ],
  },
  {
    // Named for the job, not the layer, like every other group. 'Ingress'
    // would describe HAProxy too, which is the one distinction this pair
    // exists to draw.
    label: 'Public edge',
    items: [
      { name: 'Traefik', slug: 'traefikproxy' },
      // A service we consume rather than software we run: Traefik's ACME
      // resolver issues these. GitHub Pages under Hosting and Sentry under
      // Observability are the same kind of entry. It belongs beside Traefik
      // because the resolver *is* Traefik's — the certificates are a property
      // of this edge rather than a third item on a list.
      { name: "Let's Encrypt", slug: 'letsencrypt' },
    ],
  },
  {
    label: 'Observability',
    items: [
      { name: 'Grafana', slug: 'grafana' },
      { name: 'Prometheus', slug: 'prometheus' },
      { name: 'Loki', slug: 'loki' },
      // Directly after Loki because it is the one that feeds it: a per-node
      // shipper that tails every container's output. Without it the group
      // names a log store nothing writes to.
      { name: 'Alloy', slug: 'alloy' },
      // Last for two reasons. It is the one signal that arrives rather than
      // being collected — Prometheus scrapes and Alloy tails, but an
      // exception reports itself, from inside the process that failed. And
      // it is the only thing in this group we do not run: sentry.io, so the
      // reports survive the cluster being the thing that is broken, which is
      // the case self-hosting it would not cover. Same kind of entry as
      // Let's Encrypt and GitHub Pages. /api/debug-sentry in the backend's
      // schema exists to prove the path still works.
      { name: 'Sentry', slug: 'sentry' },
      // The mirror image of Sentry, and here for the same reason: third-party
      // and off-cluster, so it still reports when the cluster is the thing
      // that is broken. Sentry hears a process announce its own failure; this
      // one hears nothing, on a schedule, and treats the silence as the
      // failure. It detects rather than carries, which is what keeps it out of
      // Alerting & triage — the same test that put Telegram there.
      { name: 'Healthchecks.io', slug: 'healthchecks' },
    ],
  },
]

// Bottom row: how it ships, where it lives, and who helps run it.
const PLATFORM_GROUPS: StackGroup[] = [
  {
    label: 'Delivery',
    items: [
      { name: 'Docker', slug: 'docker' },
      { name: 'GitHub Actions', slug: 'githubactions' },
    ],
  },
  {
    // Right after Delivery because it checks what Delivery shipped: every
    // night Trivy scans each image the cluster is running, ours and upstream
    // alike, and a fixable HIGH or CRITICAL becomes a Grafana alert. Its own
    // group rather than a third Delivery item: it watches what is already
    // running rather than gating a build, so it has nothing to do with how an
    // image gets out.
    label: 'Image scanning',
    items: [{ name: 'Trivy', slug: 'trivy' }],
  },
  {
    // Right after Image scanning because it is the other half of the same
    // question: Trivy looks for a way in, CrowdSec for someone trying one. It
    // reads the SSH, firewall and web logs already in Loki, and a detection
    // becomes a Grafana alert. Not Observability: that group collects and
    // shows signals whatever they mean, this judges one kind of them. Keep the
    // copy to detection, which is the job it does here.
    label: 'Intrusion detection',
    items: [{ name: 'CrowdSec' }],
  },
  {
    label: 'Hosting',
    items: [
      { name: 'OVH', slug: 'ovh' },
      { name: 'Hetzner', slug: 'hetzner' },
      // The GitHub mark rather than the GitHub Pages one: that is a wordmark
      // that turns to mush at glyph size (see scripts/gen-stack-logos.mjs).
      { name: 'GitHub Pages', slug: 'github' },
    ],
  },
  {
    // Right after Hosting because it turns what Hosting rents into cluster
    // nodes: one inventory sets every machine's packages, firewall, WireGuard
    // and its Nomad, Consul and Vault agents, so a new node joins the same way
    // the last one did. Its own group rather than a Delivery item: Delivery
    // ships the workloads, this shapes the hosts they land on, and it runs
    // from an operator's machine, not from CI.
    label: 'Host configuration',
    items: [{ name: 'Ansible', slug: 'ansible' }],
  },
  {
    // After Hosting because it answers what happens when a host is gone:
    // restic snapshots the databases and stateful volumes, encrypted and
    // deduplicated, to a NAS at a separate site over the WireGuard network. The repository
    // is append-only, so a compromised node can add snapshots but cannot
    // delete the ones before it.
    label: 'Backups',
    items: [{ name: 'restic' }],
  },
  {
    // Named for the job, like every other group, rather than for the
    // relationship this once carried ("Assisted by"). Ordered the way the
    // job runs: the alert arrives, then it gets worked.
    //
    // Telegram is here and not in Observability on purpose. That group
    // collects and visualises signals; Telegram does neither, it carries
    // one to a human. Filing it there would repeat the mistake that put
    // WireGuard under Delivery.
    label: 'Alerting & triage',
    items: [
      { name: 'Telegram', slug: 'telegram' },
      { name: 'Claude', slug: 'claude' },
    ],
  },
]

// The two rows scroll opposite ways, which is the whole reason for the split:
// a single long row reads as one belt, while two counter-moving ones read as
// a machine. Named constants rather than a slice of a flat list so moving a
// group between rows is an obvious edit and not an off-by-one.
export const STACK_ROWS: StackGroup[][] = [RUNTIME_GROUPS, PLATFORM_GROUPS]

/** Every group, in reading order. The rows above are the layout. */
export const STACK_GROUPS: StackGroup[] = STACK_ROWS.flat()

const Item = ({ item }: { item: StackItem }) => {
  const logo = item.slug ? STACK_LOGOS[item.slug] : undefined

  return (
    <li
      className={`stack-item${logo ? '' : ' stack-item--wordmark'}`}
      data-slug={item.slug}
      // Per-item brand colour, consumed by the hover/focus rule. Inline
      // because it is data from the generated file, not a design token.
      style={logo ? ({ '--stack-brand': logo.hex } as CSSProperties) : undefined}
    >
      {logo && (
        // Sized in both dimensions so the row cannot reflow, and hidden from
        // assistive tech: the visible name beside it is the accessible label,
        // and announcing both would read every brand twice.
        <svg
          className="stack-item-glyph"
          viewBox="0 0 24 24"
          width={26}
          height={26}
          aria-hidden="true"
          focusable="false"
        >
          <path d={logo.path} fill="currentColor" />
        </svg>
      )}
      <span className="stack-item-name">{item.name}</span>
    </li>
  )
}

// One full pass of a row's groups. Repeated as many times as the row needs to
// have somewhere to wrap to (see useCopiesToFill); every copy after the first
// is inert to assistive tech.
const Half = ({ groups, clone = false }: { groups: StackGroup[], clone?: boolean }) => (
  <div className="stack-carousel-half" aria-hidden={clone || undefined}>
    {groups.map(group => (
      <div className="stack-group" key={group.label}>
        <p className="stack-group-label">{group.label}</p>
        <ul className="stack-group-items">
          {group.items.map(item => (
            <Item key={item.name} item={item} />
          ))}
        </ul>
      </div>
    ))}
  </div>
)

// Slower than the hero feed's 30px/s: that one is glanceable cards, this one
// is names people actually read as they pass. The two rows run at different
// rates rather than mirrored ones — matched speeds make the pair read as a
// single belt sliding apart, and the eye locks onto the symmetry.
const TOP_SPEED = 25
const BOTTOM_SPEED = -21

// A duplicated track only wraps seamlessly when one copy is at least as wide
// as the viewport: scrollLeft stops at scrollWidth - clientWidth, so with two
// copies of a narrower run the wrap point sits past the end of the scroll
// range and can never be reached. These rows are short — sixteen items and
// eleven — so at desktop widths two copies is exactly that failure. Count the
// copies needed instead of assuming, and re-count on resize.
const MIN_COPIES = 2

const useCopiesToFill = (ref: RefObject<HTMLElement | null>) => {
  const [copies, setCopies] = useState(MIN_COPIES)

  useLayoutEffect(() => {
    // Not named `fit` — Biome reads that as a focused Jasmine test.
    const recount = () => {
      const el = ref.current
      const one = el?.firstElementChild?.firstElementChild
      if (!el || !(one instanceof HTMLElement)) return
      const period = one.offsetWidth
      // No layout yet (or a test environment that computes none) — leave the
      // count alone; the observer below re-runs once there is something to
      // measure.
      if (period <= 0) return
      // Travel available is (copies - 1) × period, and one full period has to
      // fit inside it — hence the + 1 rather than a bare ceiling.
      setCopies(Math.max(MIN_COPIES, Math.ceil(el.clientWidth / period) + 1))
    }

    recount()
    const ro = new ResizeObserver(recount)
    const el = ref.current
    if (el) {
      ro.observe(el)
      if (el.firstElementChild) ro.observe(el.firstElementChild)
    }
    return () => ro.disconnect()
  }, [ref])

  return copies
}

const Row = ({ groups, speed, label }: {
  groups: StackGroup[], speed: number, label: string
}) => {
  const ref = useRef<HTMLDivElement | null>(null)
  const copies = useCopiesToFill(ref)
  useMarquee(ref, { speed, copies })

  // A <section> with an accessible name rather than a div with role="group":
  // it names the region for assistive tech without an explicit role, and it
  // gives screen-reader users a landmark to jump to. The two rows carry
  // different names so a landmark list does not show the same entry twice.
  //
  // No tabIndex any more. It was here because the row used to be a scroll
  // container holding no links, which axe's scrollable-region-focusable
  // (WCAG 2.1.1 A) requires to be focusable — and Biome's
  // noNoninteractiveTabindex objected to, so it carried a suppression.
  // Animating a transform instead means there is no scroll container and
  // neither rule has anything to say. The fade mask still sits on the outer
  // wrapper, which keeps it off the layer being transformed.
  return (
    <div className="stack-carousel-mask">
      <section ref={ref} className="stack-carousel" aria-label={label}>
        <div className="stack-carousel-track">
          {Array.from({ length: copies }, (_, i) => (
            // Only the leading copy is exposed; the rest exist purely to give
            // the loop somewhere to wrap to.
            // biome-ignore lint/suspicious/noArrayIndexKey: the copies are identical by construction and distinguished only by position, so the index IS the identity — and raising `copies` then appends rather than reshuffling.
            <Half key={i} groups={groups} clone={i > 0} />
          ))}
        </div>
      </section>
    </div>
  )
}

const StackCarousel = () => (
  <div className="stack-carousel-rows">
    <Row
      groups={RUNTIME_GROUPS}
      speed={TOP_SPEED}
      label="Technology we run on: orchestration, routing and observability"
    />
    <Row
      groups={PLATFORM_GROUPS}
      speed={BOTTOM_SPEED}
      label="Technology we run on: delivery, hosting, alerting and triage"
    />
  </div>
)

export default StackCarousel
