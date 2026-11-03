import {
    AvalancheValidatorThumbnail,
    FlareFspThumbnail,
    FlareValidatorThumbnail,
    SongbirdFspThumbnail,
} from "~/components/ui/protocolThumbnails"
import { Chain, Protocol } from "~/enums"

// `Thumbnail` is a component, not a URL: these illustrations are drawn from
// the theme tokens so one drawing serves both palettes, which an <img src>
// could not do. See protocolThumbnails.tsx.
// `chain` / `protocol` key the tile's APY in the backend's ApyDto list.
export const protocolsData = [
    {
        id: 1,
        category: "Flare",
        title: "Validator",
        href: '/flare/validator',
        chain: Chain.FLARE,
        protocol: Protocol.VALIDATOR,
        Thumbnail: FlareValidatorThumbnail
    },
    {
        id: 2,
        category: "Flare",
        title: "FSP",
        href: '/flare/fsp',
        chain: Chain.FLARE,
        protocol: Protocol.FSP,
        Thumbnail: FlareFspThumbnail
    },
    {
        id: 3,
        category: "Songbird",
        title: "FSP",
        href: "/songbird/fsp",
        chain: Chain.SONGBIRD,
        protocol: Protocol.FSP,
        Thumbnail: SongbirdFspThumbnail
    },
    {
        id: 4,
        category: "Avalanche",
        title: "Validator",
        href: '/avalanche/validator',
        chain: Chain.AVALANCHE,
        protocol: Protocol.VALIDATOR,
        Thumbnail: AvalancheValidatorThumbnail
    }
]
