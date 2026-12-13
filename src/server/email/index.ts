import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { log } from "@/server/log";

/**
 * Transactional email.
 * - RESEND_API_KEY set: sent through Resend (from EMAIL_FROM).
 * - Otherwise, outside production: written to EMAIL_OUTBOX_DIR (default
 *   ./storage/outbox) as JSON, so development and tests can read them.
 * - Otherwise, in production: skipped with a warning.
 * Sending never throws: a mail outage must not undo a booking.
 */
export type Email = { to: string; subject: string; html: string; text: string; tag: string };

export async function sendEmail(email: Email): Promise<boolean> {
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "GERSTAY <bookings@gerstay.mn>",
          to: [email.to],
          subject: email.subject,
          html: email.html,
          text: email.text,
          tags: [{ name: "type", value: email.tag }],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
      return true;
    }
    if (process.env.NODE_ENV === "production" && !process.env.EMAIL_OUTBOX_DIR) {
      log.warn("email.not_configured", { tag: email.tag });
      return false;
    }
    const dir = path.resolve(
      /*turbopackIgnore: true*/ process.env.EMAIL_OUTBOX_DIR || path.join(process.cwd(), "storage", "outbox"),
    );
    await mkdir(dir, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}-${email.tag}-${Math.random().toString(36).slice(2, 8)}.json`;
    await writeFile(path.join(dir, name), JSON.stringify(email, null, 2));
    return true;
  } catch (e) {
    log.error("email.failed", { tag: email.tag, err: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** A simple, client-safe layout: a twilight header, a white card, rows of facts and one button. */
export function layout(opts: {
  lang: string;
  heading: string;
  intro: string;
  rows: [string, string][];
  note?: string;
  cta?: { label: string; href: string };
  footer: string;
}): { html: string; text: string } {
  const rows = opts.rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#5b6b82;width:40%;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html lang="${esc(opts.lang)}"><body style="margin:0;background:#eef3f8;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#13233a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:linear-gradient(120deg,#0e4a6e,#2f7fb0 55%,#e9896a);background-color:#0e4a6e;padding:24px 28px;color:#ffffff">
<div style="font-weight:700;letter-spacing:.2em;font-size:14px">GERSTAY</div>
<h1 style="margin:12px 0 0;font-size:22px;line-height:1.3">${esc(opts.heading)}</h1></td></tr>
<tr><td style="padding:24px 28px">
<p style="margin:0 0 16px;line-height:1.5">${esc(opts.intro)}</p>
${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #e3e9f0;border-bottom:1px solid #e3e9f0">${rows}</table>` : ""}
${opts.note ? `<p style="margin:16px 0 0;font-size:14px;line-height:1.5;color:#5b6b82">${esc(opts.note)}</p>` : ""}
${opts.cta ? `<p style="margin:24px 0 0"><a href="${esc(opts.cta.href)}" style="display:inline-block;background:#1f6f9f;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:999px">${esc(opts.cta.label)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:16px 28px;background:#f5f8fb;font-size:12px;color:#5b6b82">${esc(opts.footer)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    opts.heading,
    "",
    opts.intro,
    "",
    ...opts.rows.map(([k, v]) => `${k}: ${v}`),
    ...(opts.note ? ["", opts.note] : []),
    ...(opts.cta ? ["", `${opts.cta.label}: ${opts.cta.href}`] : []),
    "",
    opts.footer,
  ].join("\n");
  return { html, text };
}
