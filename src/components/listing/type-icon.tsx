import { BedDouble, Building2, House, Tent, TreePine, Warehouse, type LucideIcon } from "lucide-react";
import type { PropertyType } from "@/lib/listing/schemas";

const icons: Record<PropertyType, LucideIcon> = {
  ger_camp: Tent,
  hotel: Building2,
  guesthouse: House,
  hostel: BedDouble,
  lodge: TreePine,
  homestay: Warehouse,
};

export function PropertyTypeIcon({ type, className }: { type: PropertyType; className?: string }) {
  const Icon = icons[type];
  return <Icon aria-hidden className={className} />;
}
