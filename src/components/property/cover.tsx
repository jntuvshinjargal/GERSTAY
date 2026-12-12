import { BedDouble, Building2, House, Tent, TreePine, Warehouse, type LucideIcon } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import type { PropertyType } from "@/lib/listing/schemas";
import { cn } from "@/lib/utils";

const typeArt: Record<PropertyType, { icon: LucideIcon; gradient: string }> = {
  ger_camp: { icon: Tent, gradient: "from-[#13486a] via-[#1d6a96] to-[#f08a67]" },
  hotel: { icon: Building2, gradient: "from-[#1b2a4a] via-[#3d5a8a] to-[#7a6bb8]" },
  guesthouse: { icon: House, gradient: "from-[#3a2f5c] via-[#7a6bb8] to-[#f5b46a]" },
  hostel: { icon: BedDouble, gradient: "from-[#13486a] via-[#2f7fa8] to-[#8ccbf0]" },
  lodge: { icon: TreePine, gradient: "from-[#123f3a] via-[#2a7f73] to-[#f5b46a]" },
  homestay: { icon: Warehouse, gradient: "from-[#4b3f7a] via-[#a06a8c] to-[#f08a67]" },
};

/** Cover photo, or twilight gradient art for the property type when there is none. */
export function PropertyCover({
  type,
  url,
  alt,
  sizes,
  className,
  iconClassName,
  children,
}: {
  type: PropertyType;
  url: string | null;
  alt: string;
  sizes: string;
  className?: string;
  iconClassName?: string;
  children?: ReactNode;
}) {
  const art = typeArt[type];
  const Icon = art.icon;
  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-br", art.gradient, className)}>
      {url ? (
        <Image src={url} alt={alt} fill sizes={sizes} className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
      ) : (
        <Icon
          aria-hidden
          strokeWidth={1}
          className={cn("absolute bottom-3 right-4 size-24 text-white/25 transition-transform duration-500 group-hover:scale-110", iconClassName)}
        />
      )}
      {children}
    </div>
  );
}
