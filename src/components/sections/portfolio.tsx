import { useState } from 'react'
import { Link } from 'react-router'
import useSWR from 'swr'
import { RiArrowRightUpLine } from '@remixicon/react'
import { LandingPageService } from '~/backendApi'
import { protocolsData } from '../../utils/data/protocols'
import PageHeader from '~/components/ui/pageHeader'
import { Formatter } from '~/utils/misc/formatter'
import { REFRESH_QUERY_SLOW_MS } from '~/constants'
import './portfolio.scss'

// The APYs are the same for every wallet, but the backend only serves them
// from the per-user endpoint, so this asks on behalf of the zero address and
// ignores the balances. A stopgap: the proper source is an `apys` field on
// /api/page/info, which the hero already fetches.
const APY_PROBE_ADDRESS = '0x0000000000000000000000000000000000000000'

const apyKey = (chain: number, protocol: number) => `${chain}:${protocol}`

const formatApy = (apy: number | undefined) =>
    apy == null ? Formatter.NO_VALUE : Formatter.percent(apy)

const useProtocolApys = (): Map<string, number> | undefined => {
    const { data } = useSWR(['protocol-apys'], async () => {
        const resp = await LandingPageService.pageControllerGetUserInfo(APY_PROBE_ADDRESS)
        if (resp?.data == null) throw new Error(resp?.error)
        return new Map(resp.data.apys.map(a => [apyKey(a.chain, a.protocol), a.apy]))
    }, { refreshInterval: REFRESH_QUERY_SLOW_MS })
    return data
}

const Portfolio = () => {
    const [category, setCategory] = useState('All')
    const apys = useProtocolApys()

    const filteredCategory = ['All']
    protocolsData.forEach(({ category }) => {
        if (!filteredCategory.includes(category)) filteredCategory.push(category)
    })

    const filteredProjects = category === 'All'
        ? protocolsData
        : protocolsData.filter(p => p.category === category)

    return (
        <section className="protocols">
            <div className="container">
                <PageHeader variant="section" title="Protocols">
                    Validator and protocol-signing services on Flare, Avalanche, and
                    the Songbird canary network. Each protocol specifies its own rules
                    and reward structure.
                </PageHeader>

                <ul className="protocols-filter">
                    {filteredCategory.map((item) => (
                        <li key={item}>
                            <button
                                type="button"
                                onClick={() => setCategory(item)}
                                className={item === category ? 'active' : ''}
                            >
                                {item}
                            </button>
                        </li>
                    ))}
                </ul>

                <div className="protocols-grid">
                    {filteredProjects.map(({ id, category, title, href, chain, protocol, Thumbnail }) => (
                        <Link key={id} to={href} className="protocols-tile">
                            <div className="protocols-tile-image">
                                <Thumbnail />
                            </div>
                            <div className="protocols-tile-content">
                                {/* The APY shares the chain label's line, so it adds no height.
                                    "—" until loaded or on failure, so the row never reflows. */}
                                <div className="protocols-tile-meta">
                                    <span className="protocols-tile-category">{category}</span>
                                    <span className="protocols-tile-apy">
                                        <span className="protocols-tile-apy-value">
                                            {formatApy(apys?.get(apyKey(chain, protocol)))}
                                        </span>
                                        {' '}APY
                                    </span>
                                </div>
                                <h3 className="protocols-tile-title">
                                    <span>{title}</span>
                                    <RiArrowRightUpLine size={16} className="protocols-tile-arrow" />
                                </h3>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>
        </section>
    )
}

export default Portfolio
