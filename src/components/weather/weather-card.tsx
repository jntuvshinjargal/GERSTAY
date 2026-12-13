import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  CloudOff,
  Droplets,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  TriangleAlert,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { conditionOf, severe, type Condition } from "@/lib/weather/codes";
import { cn } from "@/lib/utils";
import { getForecast } from "@/server/weather";

const icons: Record<Condition, { day: LucideIcon; night: LucideIcon }> = {
  clear: { day: Sun, night: Moon },
  mostlyClear: { day: CloudSun, night: CloudMoon },
  partlyCloudy: { day: CloudSun, night: CloudMoon },
  overcast: { day: Cloud, night: Cloud },
  fog: { day: CloudFog, night: CloudFog },
  drizzle: { day: CloudDrizzle, night: CloudDrizzle },
  rain: { day: CloudRain, night: CloudRain },
  snow: { day: CloudSnow, night: CloudSnow },
  thunder: { day: CloudLightning, night: CloudLightning },
};

export function WeatherIcon({ code, isDay = true, className }: { code: number; isDay?: boolean; className?: string }) {
  const set = icons[conditionOf(code)];
  const Icon = isDay ? set.day : set.night;
  return <Icon aria-hidden className={className} />;
}

/** "08:15" from Open-Meteo's local ISO time ("2026-07-10T08:15"). */
const clock = (iso: string) => iso.slice(11, 16);

/**
 * Current conditions, the next 24 hours and 7 days at a point. Everything is
 * formatted here on the server (see AGENTS.md on Intl in the browser). Renders
 * a short notice instead when the weather service is unavailable, so pages
 * never fail because of it.
 */
export async function WeatherCard({ lat, lng, title, className }: { lat: number; lng: number; title?: string; className?: string }) {
  const t = await getTranslations("Weather");
  const [forecast, format] = await Promise.all([getForecast(lat, lng), getFormatter()]);
  const heading = title ?? t("title");

  if (!forecast) {
    return (
      <section aria-label={heading} data-weather="unavailable" className={cn("rounded-2xl border border-dashed border-border bg-surface p-5", className)}>
        <h3 className="font-semibold">{heading}</h3>
        <p className="mt-2 flex items-center gap-2 text-sm text-muted">
          <CloudOff aria-hidden className="size-4 shrink-0" />
          {t("unavailable")}
        </p>
      </section>
    );
  }

  const { current, hourly, daily } = forecast;
  const deg = (n: number) => `${format.number(Math.round(n))}°`;
  const today = daily[0];
  const warn = daily.slice(0, 3).find((d) => severe(d.code) || d.windMaxKmh >= 45);
  const weekday = (date: string, i: number) =>
    i === 0 ? t("today") : format.dateTime(new Date(`${date}T00:00:00Z`), { weekday: "short", timeZone: "UTC" });

  return (
    <section aria-label={heading} data-weather="ok" className={cn("overflow-hidden rounded-2xl border border-border bg-surface", className)}>
      <div className="bg-twilight p-5 text-white">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-white/80">{heading}</h3>
            <p className="mt-1 text-4xl font-bold tracking-tight" data-testid="weather-now">
              {deg(current.temperature)}
            </p>
            <p className="mt-1 font-medium">{t(`sky.${conditionOf(current.code)}`)}</p>
            <p className="text-sm text-white/80">{t("feelsLike", { temp: deg(current.feelsLike) })}</p>
          </div>
          <WeatherIcon code={current.code} isDay={current.isDay} className="size-16 text-white/90" />
        </div>
        <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/90">
          <div className="flex items-center gap-1.5">
            <dt>
              <Wind aria-hidden className="size-4" />
              <span className="sr-only">{t("wind")}</span>
            </dt>
            <dd>{t("windValue", { speed: format.number(Math.round(current.windKmh)) })}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt>
              <Droplets aria-hidden className="size-4" />
              <span className="sr-only">{t("humidity")}</span>
            </dt>
            <dd>{format.number(current.humidity / 100, { style: "percent" })}</dd>
          </div>
          {today && (
            <>
              <div className="flex items-center gap-1.5">
                <dt>
                  <Sunrise aria-hidden className="size-4" />
                  <span className="sr-only">{t("sunrise")}</span>
                </dt>
                <dd>{clock(today.sunrise)}</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt>
                  <Sunset aria-hidden className="size-4" />
                  <span className="sr-only">{t("sunset")}</span>
                </dt>
                <dd>{clock(today.sunset)}</dd>
              </div>
            </>
          )}
        </dl>
      </div>

      {warn && (
        <p role="note" className="flex items-start gap-2 border-b border-border bg-warm/15 px-5 py-3 text-sm">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("advisory", { day: weekday(warn.date, daily.indexOf(warn)) })}
        </p>
      )}

      <div className="px-5 pt-4">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("next24")}</h4>
        {/* Scrolls sideways on narrow screens: focusable so keyboard users can scroll it too. */}
        <ol
          tabIndex={0}
          aria-label={t("next24")}
          className="mt-2 flex gap-1 overflow-x-auto rounded-xl pb-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {hourly
            .filter((_, i) => i % 3 === 0)
            .map((h) => (
              <li key={h.time} className="flex min-w-14 flex-col items-center gap-1 rounded-xl px-2 py-2 text-sm">
                <span className="text-xs text-muted">{clock(h.time)}</span>
                <WeatherIcon code={h.code} isDay={h.isDay} className="size-5 text-primary" />
                <span className="font-medium">{deg(h.temperature)}</span>
                {h.precipChance != null && h.precipChance >= 20 && (
                  <span className="text-[11px] text-primary">{format.number(h.precipChance / 100, { style: "percent" })}</span>
                )}
              </li>
            ))}
        </ol>
      </div>

      <div className="border-t border-border px-5 py-3">
        <h4 className="sr-only">{t("week")}</h4>
        <ol className="divide-y divide-border">
          {daily.map((d, i) => (
            <li key={d.date} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-20 shrink-0 truncate font-medium">{weekday(d.date, i)}</span>
              <WeatherIcon code={d.code} className="size-5 text-primary" />
              <span className="sr-only">{t(`sky.${conditionOf(d.code)}`)}</span>
              <span className="w-10 text-xs text-primary">
                {d.precipChance != null && d.precipChance >= 20 ? format.number(d.precipChance / 100, { style: "percent" }) : ""}
              </span>
              <span className="ml-auto tabular-nums text-muted">{deg(d.min)}</span>
              <span className="h-1.5 w-16 rounded-full bg-gradient-to-r from-primary/40 to-accent" aria-hidden />
              <span className="tabular-nums font-medium">{deg(d.max)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-[11px] text-muted">
          {t("source")}{" "}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
            Open-Meteo
          </a>
        </p>
      </div>
    </section>
  );
}

export function WeatherSkeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("h-96 animate-pulse rounded-2xl bg-surface-muted", className)} />;
}
