import {
  Accessibility,
  ArrowUpDown,
  BatteryCharging,
  Bike,
  Car,
  Cctv,
  DoorOpen,
  Droplets,
  Flame,
  Phone,
  ShieldCheck,
  Sun,
  Zap,
} from "lucide-react";
import type { Facility } from "@/lib/constants";

const ICONS: Record<Facility, React.ComponentType<{ className?: string }>> = {
  lift: ArrowUpDown,
  generator: Zap,
  gas_line: Flame,
  car_parking: Car,
  bike_parking: Bike,
  security_guard: ShieldCheck,
  cctv: Cctv,
  rooftop: Sun,
  ips: BatteryCharging,
  wasa_water: Droplets,
  intercom: Phone,
  fire_exit: DoorOpen,
  wheelchair: Accessibility,
};

export function FacilityIcon({ k, className }: { k: Facility; className?: string }) {
  const Icon = ICONS[k];
  return <Icon className={className} />;
}
