import { Binoculars, Droplets, Landmark, MapPin, Mountain, Sun, Thermometer, TreePine, Trees, Waves, Wind, type LucideIcon } from "lucide-react";

const icons: Record<string, LucideIcon> = {
  lake: Waves,
  mountain: Mountain,
  waterfall: Droplets,
  desert: Sun,
  steppe: Wind,
  forest: TreePine,
  hot_spring: Thermometer,
  historic: Landmark,
  viewpoint: Binoculars,
  national_park: Trees,
};

/** Icon for a scenic spot category. */
export function SpotIcon({ category, className }: { category: string; className?: string }) {
  const Icon = icons[category] ?? MapPin;
  return <Icon aria-hidden className={className} />;
}
