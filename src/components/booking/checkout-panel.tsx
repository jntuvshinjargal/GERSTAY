"use client";

import { CreditCard, ExternalLink, Loader2, QrCode, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/field";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { cancelTripAction, checkPaymentAction, payAction, type PayResult } from "@/server/actions/bookings";
import type { ProviderId } from "@/server/payments/types";
import type { BookingStatus } from "@/server/queries/dashboard";

type Qr = Extract<PayResult, { ok: true }>["qr"];
type PayError = Extract<PayResult, { ok: false }>["error"];

const POLL_MS = 3000;

/** Re-checks the booking every few seconds and refreshes the page once its status changes. */
export function usePaymentPoll(code: string, active: boolean, rendered: BookingStatus) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const tick = async () => {
      const { status } = await checkPaymentAction(code).catch(() => ({ status: rendered }));
      if (stopped) return;
      if (status !== rendered) router.refresh();
      else timer = setTimeout(tick, POLL_MS);
    };
    let timer = setTimeout(tick, 500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [code, active, rendered, router]);
}

function Countdown({ until, onEnd }: { until: string; onEnd: () => void }) {
  const t = useTranslations("Booking");
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  const ended = useRef(false);
  useEffect(() => {
    const id = setInterval(() => {
      const ms = Math.max(0, end - Date.now());
      setLeft(ms);
      if (ms === 0 && !ended.current) {
        ended.current = true;
        onEnd();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [end, onEnd]);
  const mm = String(Math.floor(left / 60000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium",
        left < 120_000 ? "bg-accent/15 text-accent" : "bg-primary/10 text-primary",
      )}
      role="timer"
      aria-live="off"
    >
      <Timer aria-hidden className="size-4" />
      {t("holdLeft", { time: `${mm}:${ss}` })}
    </p>
  );
}

export function CheckoutPanel({
  code,
  holdExpiresAt,
  providers,
  returning,
}: {
  code: string;
  holdExpiresAt: string;
  providers: ProviderId[];
  /** Back from Stripe's page: confirm right away. */
  returning: boolean;
}) {
  const t = useTranslations("Booking");
  const router = useRouter();
  const [qr, setQr] = useState<Qr>();
  const [error, setError] = useState<PayError>();
  const [busy, setBusy] = useState<ProviderId | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, startCancel] = useTransition();

  usePaymentPoll(code, !!qr || returning, "pending_payment");

  async function pay(provider: ProviderId) {
    setBusy(provider);
    setError(undefined);
    const result = await payAction(code, provider).catch(() => ({ ok: false, error: "provider" }) as const);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      if (result.error === "expired" || result.error === "notPayable") router.refresh();
      return;
    }
    if (result.redirectUrl) {
      setRedirecting(true);
      window.location.assign(result.redirectUrl);
      return;
    }
    if (result.qr) setQr(result.qr);
  }

  return (
    <div className="space-y-6">
      <Countdown until={holdExpiresAt} onEnd={() => router.refresh()} />

      {returning && (
        <FormAlert tone="info">
          <span className="inline-flex items-center gap-2">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            {t("confirming")}
          </span>
        </FormAlert>
      )}
      {error && <FormAlert>{t(`payError.${error}`)}</FormAlert>}

      {providers.length === 0 ? (
        <FormAlert tone="info">{t("noProviders")}</FormAlert>
      ) : (
        <section aria-labelledby="pay-title">
          <h2 id="pay-title" className="text-lg font-semibold">
            {t("payWith")}
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {providers.includes("qpay") && (
              <button
                type="button"
                onClick={() => pay("qpay")}
                disabled={busy !== null || redirecting}
                aria-pressed={!!qr}
                className={cn(
                  "flex items-start gap-3 rounded-2xl border bg-surface p-4 text-left transition-colors hover:border-primary disabled:opacity-60",
                  qr ? "border-primary ring-2 ring-primary/20" : "border-border",
                )}
              >
                {busy === "qpay" ? (
                  <Loader2 aria-hidden className="mt-0.5 size-5 animate-spin text-primary" />
                ) : (
                  <QrCode aria-hidden className="mt-0.5 size-5 text-primary" />
                )}
                <span>
                  <span className="block font-semibold">{t("qpay")}</span>
                  <span className="block text-sm text-muted">{t("qpayHint")}</span>
                </span>
              </button>
            )}
            {providers.includes("stripe") && (
              <button
                type="button"
                onClick={() => pay("stripe")}
                disabled={busy !== null || redirecting}
                className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-primary disabled:opacity-60"
              >
                {busy === "stripe" || redirecting ? (
                  <Loader2 aria-hidden className="mt-0.5 size-5 animate-spin text-primary" />
                ) : (
                  <CreditCard aria-hidden className="mt-0.5 size-5 text-primary" />
                )}
                <span>
                  <span className="block font-semibold">{t("card")}</span>
                  <span className="block text-sm text-muted">{redirecting ? t("redirecting") : t("cardHint")}</span>
                </span>
              </button>
            )}
          </div>
        </section>
      )}

      {qr && (
        <section aria-labelledby="qr-title" className="rounded-2xl border border-border bg-surface p-5" data-testid="qpay-qr">
          <h3 id="qr-title" className="font-semibold">
            {t("scan")}
          </h3>
          <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start">
            <div
              className="mx-auto w-52 shrink-0 rounded-xl bg-white p-2 sm:mx-0 [&_svg]:h-auto [&_svg]:w-full"
              role="img"
              aria-label={t("scan")}
              // The SVG comes from our own server (qrcode library), not from user input.
              dangerouslySetInnerHTML={{ __html: qr.svg }}
            />
            <div className="min-w-0 flex-1 space-y-3">
              {qr.links.length > 0 && (
                <>
                  <p className="text-sm text-muted">{t("orOpen")}</p>
                  <ul className="flex flex-wrap gap-2">
                    {qr.links.map((l) => (
                      <li key={l.link}>
                        <a
                          href={l.link}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary hover:text-primary"
                        >
                          {l.description || l.name}
                          <ExternalLink aria-hidden className="size-3.5" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {qr.shortUrl && (
                <a href={qr.shortUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline-offset-2 hover:underline">
                  {t("shortLink")}
                </a>
              )}
              <p className="flex items-center gap-2 text-sm font-medium" role="status">
                <Loader2 aria-hidden className="size-4 animate-spin text-primary" />
                {t("waiting")}
              </p>
            </div>
          </div>
        </section>
      )}

      <p className="text-xs text-muted">{t("secure")}</p>

      <div className="border-t border-border pt-4">
        {confirmCancel ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">{t("cancelHoldConfirm")}</span>
            <button
              type="button"
              disabled={cancelling}
              onClick={() =>
                startCancel(async () => {
                  await cancelTripAction(code);
                  router.refresh();
                })
              }
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              {cancelling && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {t("cancelHold")}
            </button>
            <button type="button" onClick={() => setConfirmCancel(false)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {t("keep")}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmCancel(true)} className="text-sm text-muted underline-offset-2 hover:underline">
            {t("cancelHold")}
          </button>
        )}
      </div>
    </div>
  );
}

/** On the "hold ended" screen: a payment made at the last second may still land. */
export function LatePaymentCheck({ code }: { code: string }) {
  const [active, setActive] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setActive(false), 45_000);
    return () => clearTimeout(id);
  }, []);
  usePaymentPoll(code, active, "expired");
  return null;
}
