// Maps the icon NAME stored on each Admin-managed category (database) to a lucide icon component.
// Add a name here when the Admin wants to use a new icon for a category.
import {
  HeartPulse, LifeBuoy, Flame, Waves, Car, Droplets, Home, AlertTriangle,
  Ambulance, ShieldAlert, Truck, Utensils, Zap, Siren,
} from 'lucide-react';

export const CATEGORY_ICONS = {
  HeartPulse, LifeBuoy, Flame, Waves, Car, Droplets, Home, AlertTriangle,
  Ambulance, ShieldAlert, Truck, Utensils, Zap, Siren,
};

export const iconFor = (name) => CATEGORY_ICONS[name] || AlertTriangle;