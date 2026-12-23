import { useEffect, useMemo, useState } from "react"
import type { CSSProperties } from "react"
import {
  initialIcon,
  nativeIcon,
  resolveIcon,
  type IconSource,
} from "@/lib/icon-quality"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { brandOf } from "@/lib/brands"
import { domainOf } from "@/lib/bookmarks"
import { cn } from "@/lib/utils"

export function Favicon({
  url,
  label,
  className,
  online = false,
  artwork = false,
}: {
  url: string
  label?: string
  className?: string
  online?: boolean
  artwork?: boolean
}) {
  if (artwork && !brandOf(url).artwork)
    return (
      <AdaptiveIcon
        key={url + online}
        url={url}
        label={label}
        online={online}
      />
    )
  return (
    <SiteIcon
      key={`${url}:${online}`}
      url={url}
      label={label}
      className={className}
      online={online}
      artwork={artwork}
    />
  )
}

function SiteIcon({
  url,
  label,
  className,
  online,
  artwork,
}: {
  url: string
  label?: string
  className?: string
  online: boolean
  artwork: boolean
}) {
  const brand = brandOf(url)
  const sources = useMemo(() => {
    const result: string[] = []
    if (artwork && brand.artwork) result.push(brand.artwork)
    if (brand.icon) result.push(brand.icon)
    const native = nativeIcon(url)
    if (native) result.push(native)
    try {
      const parsed = new URL(url)
      if (online && ["http:", "https:"].includes(parsed.protocol))
        result.push(`${parsed.origin}/favicon.ico`)
    } catch {
      /* A letter is used for invalid bookmarks. */
    }
    return result
  }, [url, online, artwork, brand.artwork, brand.icon])
  const [tier, setTier] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const localArt = artwork && tier === 0 ? brand.artwork : undefined
  useEffect(() => {
    if (localArt || loaded || tier >= sources.length) return
    const timer = setTimeout(() => setTier((current) => current + 1), 3500)
    return () => clearTimeout(timer)
  }, [localArt, loaded, tier, sources.length])
  if (localArt)
    return (
      <span className={cn("site-icon", className)} data-artwork="true">
        <img
          className="size-full"
          src={localArt}
          data-slot="avatar-image"
          alt=""
          onError={() => setTier(1)}
        />
      </span>
    )
  return (
    <Avatar className={cn("site-icon", className)}>
      {sources[tier] && (
        <AvatarImage
          key={sources[tier]}
          src={sources[tier]}
          alt=""
          referrerPolicy="no-referrer"
          onLoadingStatusChange={(status) => {
            if (status === "loaded") setLoaded(true)
            if (status === "error") setTier((current) => current + 1)
          }}
        />
      )}
      {!sources[tier] && (
        <AvatarFallback>
          {(label || domainOf(url)).trim().slice(0, 1).toUpperCase()}
        </AvatarFallback>
      )}
    </Avatar>
  )
}

function AdaptiveIcon({
  url,
  label,
  online,
}: {
  url: string
  label?: string
  online: boolean
}) {
  const [icon, setIcon] = useState<IconSource | null | undefined>(() =>
    initialIcon(url, online)
  )
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const done = () => {
      if (!signal.aborted) setIcon((previous) => previous ?? null)
    }
    void resolveIcon(url, online, signal, (source) => {
      if (!signal.aborted) setIcon(source)
    }).then(done, done)
    return () => controller.abort()
  }, [url, online])
  const style = {
    "--mark-color": icon?.color,
    "--source-pixels": icon?.pixels,
  } as CSSProperties
  return (
    <span
      className="site-icon adaptive-icon relative"
      style={style}
      data-icon-pending={icon === undefined || undefined}
      data-source-pixels={icon?.pixels}
      data-small={(icon && icon.pixels <= 20) || undefined}
    >
      {icon ? (
        <img
          src={icon.src}
          alt=""
          data-slot="avatar-image"
          referrerPolicy="no-referrer"
          onError={() => setIcon(null)}
        />
      ) : (
        icon === null && (
          <span
            className="grid size-full place-items-center"
            data-slot="avatar-fallback"
          >
            {Array.from((label || domainOf(url)).trim())[0]?.toUpperCase()}
          </span>
        )
      )}
    </span>
  )
}
