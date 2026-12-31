/**
 * Offline Lucide icon renderer (bundled directly from the lucide npm package).
 */

import {
  Home,
  ArrowLeftRight,
  Plus,
  BarChart3,
  Menu,
  Wallet,
  Banknote,
  Landmark,
  Smartphone,
  TrendingUp,
  TrendingDown,
  HandCoins,
  Calendar,
  Tag,
  Download,
  Upload,
  Settings,
  ShieldCheck,
  Search,
  Trash2,
  Pencil,
  Archive,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  X,
  Share2,
  FileSpreadsheet,
  FileJson,
  Sun,
  Moon,
  Info,
  Check,
  PlusCircle,
  Utensils,
  Bus,
  ShoppingBag,
  BookOpen,
  HeartPulse,
  Receipt,
  Phone,
  Film,
  User,
  Users,
  MoreHorizontal,
  GraduationCap,
  Briefcase,
  Store,
  Laptop,
  Gift
} from 'lucide';

const ICONS = {
  home: Home,
  transactions: ArrowLeftRight,
  plus: Plus,
  reports: BarChart3,
  more: Menu,
  wallet: Wallet,
  banknote: Banknote,
  landmark: Landmark,
  smartphone: Smartphone,
  'trending-up': TrendingUp,
  'trending-down': TrendingDown,
  'hand-coins': HandCoins,
  calendar: Calendar,
  tag: Tag,
  download: Download,
  upload: Upload,
  settings: Settings,
  shield: ShieldCheck,
  search: Search,
  trash: Trash2,
  edit: Pencil,
  archive: Archive,
  restore: RotateCcw,
  'chevron-right': ChevronRight,
  'chevron-left': ChevronLeft,
  close: X,
  share: Share2,
  csv: FileSpreadsheet,
  json: FileJson,
  sun: Sun,
  moon: Moon,
  info: Info,
  check: Check,
  'plus-circle': PlusCircle,
  utensils: Utensils,
  bus: Bus,
  'shopping-bag': ShoppingBag,
  'book-open': BookOpen,
  'heart-pulse': HeartPulse,
  receipt: Receipt,
  phone: Phone,
  film: Film,
  user: User,
  users: Users,
  'more-horizontal': MoreHorizontal,
  'graduation-cap': GraduationCap,
  briefcase: Briefcase,
  store: Store,
  laptop: Laptop,
  gift: Gift
};

/**
 * Convert a Lucide icon definition into an inline SVG HTML string.
 * Lucide v0.469 exports icon nodes as ["svg", rootAttrs, [[tag, attrs], ...]].
 */
export function iconSvg(name, size = 20, extraClass = '') {
  const iconDef = ICONS[name] || Tag;
  const childNodes = Array.isArray(iconDef) && iconDef[0] === 'svg' && Array.isArray(iconDef[2])
    ? iconDef[2]
    : (Array.isArray(iconDef) ? iconDef : []);

  const children = childNodes
    .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string')
    .map(([tag, attrs = {}]) => {
      const attrStr = Object.entries(attrs)
        .map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)
        .join(' ');
      return `<${tag} ${attrStr}></${tag}>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide ${extraClass}" aria-hidden="true">${children}</svg>`;
}
