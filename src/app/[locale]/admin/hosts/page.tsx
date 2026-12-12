import { Users } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButtons, type ActionButton } from "@/components/dashboard/action-buttons";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { rejectHost, verifyHost } from "@/server/actions/admin";
import { requireRole } from "@/server/auth/session";
import { getAdminHosts } from "@/server/queries/listings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard.admin");
  return { title: t("hostsTitle") };
}

const tone = { pending: "warn", verified: "success", rejected: "danger" } as const;

export default async function AdminHostsPage() {
  await requireRole("admin");
  const [t, format, hosts] = await Promise.all([getTranslations("Dashboard.admin"), getFormatter(), getAdminHosts()]);

  const buttonsFor = (h: (typeof hosts)[number]): ActionButton[] => [
    ...(h.verificationStatus !== "verified"
      ? [{ key: "verify", label: t("verify"), tone: "primary" as const, action: verifyHost.bind(null, h.userId) }]
      : []),
    ...(h.verificationStatus !== "rejected"
      ? [{ key: "reject", label: t("rejectHost"), tone: "danger" as const, confirm: t("rejectHostConfirm"), action: rejectHost.bind(null, h.userId) }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={t("hostsTitle")} subtitle={t("hostsSubtitle")} />
      <Panel>
        {hosts.length ? (
          <ul className="divide-y divide-border">
            {hosts.map((h) => (
              <li key={h.userId} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{h.businessName}</p>
                    <Badge tone={tone[h.verificationStatus]}>{t(`hostStatus.${h.verificationStatus}`)}</Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">
                    {h.name} · {h.email}
                    {h.phone && <> · {h.phone}</>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {h.businessRegNo && <>{t("regNo", { regNo: h.businessRegNo })} · </>}
                    {t("hostListings", { count: h.listings })} · {format.dateTime(new Date(h.createdAt), { dateStyle: "medium" })}
                  </p>
                </div>
                <ActionButtons buttons={buttonsFor(h)} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Users} title={t("pendingHostsEmpty")} />
        )}
      </Panel>
    </div>
  );
}
