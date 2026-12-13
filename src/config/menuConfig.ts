import { ModuleTab } from '../types';
import { LoginCategory } from '../context/AuthContext';

export type SidebarMenuGroup = 'Planning' | 'Operations & IE' | 'Data & Setup' | 'Governance';

export interface MenuCatalogItem {
  id: ModuleTab;
  label: string;
  shortLabel: string;
  description: string;
  group: SidebarMenuGroup;
  adminOnly?: boolean;
}

export const MENU_CATALOG: MenuCatalogItem[] = [
  {
    id: 'planning',
    label: 'Planning Board',
    shortLabel: 'Planning',
    description: 'Interactive Gantt schedule, drag-and-drop allocations, and line balancing',
    group: 'Planning'
  },
  {
    id: 'reports',
    label: 'Master Schedule',
    shortLabel: 'Master Sched.',
    description: 'Day-wise production grid, FRP timeline reports, and Excel/CSV exports',
    group: 'Planning'
  },
  {
    id: 'engine',
    label: 'Line Allocation',
    shortLabel: 'Line Alloc.',
    description: 'Forward/backward planning engine, capacity checks, and T&A milestones',
    group: 'Planning'
  },
  {
    id: 'production_tracking',
    label: 'Production Status',
    shortLabel: 'Prod. Status',
    description: 'Daily cutting, sewing, finishing actuals and live production tracking',
    group: 'Operations & IE'
  },
  {
    id: 'ie_cad',
    label: 'IE Engineering',
    shortLabel: 'IE Eng.',
    description: 'Operation bulletins, learning curve, operator allocation, and thread CAD',
    group: 'Operations & IE'
  },
  {
    id: 'operator_skill_matrix',
    label: 'Operator Skill Matrix',
    shortLabel: 'Skill Matrix',
    description: 'Operator skill matrix certifications, training records, and skill gap analysis',
    group: 'Operations & IE'
  },
  {
    id: 'orders',
    label: 'Order Database',
    shortLabel: 'Orders',
    description: 'Buyer PO repository, order quantities, SMV, ETD, and status tracking',
    group: 'Data & Setup'
  },
  {
    id: 'import',
    label: 'Excel Upload',
    shortLabel: 'Excel Upload',
    description: 'Import buyer schedules and production workbooks from Excel/CSV files',
    group: 'Data & Setup'
  },
  {
    id: 'master',
    label: 'Master Data',
    shortLabel: 'Master Data',
    description: 'Factories, sewing lines, working calendar, process offsets, buyers, and styles',
    group: 'Data & Setup'
  },
  {
    id: 'audit',
    label: 'Audit Log',
    shortLabel: 'Audit Log',
    description: 'Chronological record of schedule edits, imports, and system changes',
    group: 'Governance'
  },
  {
    id: 'user_control',
    label: 'UAC · User Access Control',
    shortLabel: 'UAC',
    description: 'Manage users, passwords, user-wise menu permissions, guest passes, and sessions',
    group: 'Governance',
    adminOnly: true
  }
];

export const MENU_GROUPS: SidebarMenuGroup[] = [
  'Planning',
  'Operations & IE',
  'Data & Setup',
  'Governance'
];

export const ALL_MENU_IDS: ModuleTab[] = MENU_CATALOG.map(item => item.id);

export const OPERATIONAL_MENU_IDS: ModuleTab[] = MENU_CATALOG.filter(item => !item.adminOnly).map(
  item => item.id
);

const VALID_MENU_SET = new Set<string>(ALL_MENU_IDS);

export interface MenuAccessPreset {
  id: string;
  label: string;
  menus: ModuleTab[];
}

export const MENU_ACCESS_PRESETS: MenuAccessPreset[] = [
  {
    id: 'all_operational',
    label: 'All Operational',
    menus: [...OPERATIONAL_MENU_IDS]
  },
  {
    id: 'planning_team',
    label: 'Planning Team',
    menus: ['planning', 'reports', 'engine', 'orders']
  },
  {
    id: 'floor_tracking',
    label: 'Floor Tracking',
    menus: ['planning', 'production_tracking', 'reports']
  },
  {
    id: 'ie_team',
    label: 'IE Engineering',
    menus: ['ie_cad', 'operator_skill_matrix', 'master', 'planning', 'reports']
  },
  {
    id: 'merchandising',
    label: 'Merchandising',
    menus: ['orders', 'import', 'reports', 'planning']
  },
  {
    id: 'executive',
    label: 'Executive View',
    menus: ['planning', 'reports', 'production_tracking', 'audit']
  }
];

/** Maps auxiliary internal tabs to their governing sidebar menu permission key. */
export function resolveGoverningMenuId(tab: ModuleTab): ModuleTab {
  if (tab === 'allocation') return 'engine';
  if (tab === 'factory') return 'master';
  return tab;
}

/** Sanitizes an arbitrary allowedMenus array against the valid menu catalog and user role. */
export function sanitizeAllowedMenus(
  raw: unknown,
  category: LoginCategory
): ModuleTab[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const deduped: ModuleTab[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    if (!VALID_MENU_SET.has(entry)) continue;
    const id = entry as ModuleTab;
    if (id === 'user_control' && category !== 'Admin') continue;
    if (!deduped.includes(id)) {
      deduped.push(id);
    }
  }
  return deduped;
}

/** Default menu list when no custom per-user UAC override is assigned. */
export function getDefaultMenusForCategory(category: LoginCategory | null): ModuleTab[] {
  if (!category) return [];
  if (category === 'Admin') return [...ALL_MENU_IDS];
  return [...OPERATIONAL_MENU_IDS];
}

/** Resolves the effective list of sidebar menus a user can access. */
export function resolveEffectiveMenus(
  category: LoginCategory | null,
  allowedMenus?: ModuleTab[] | null
): ModuleTab[] {
  if (!category) return [];
  if (Array.isArray(allowedMenus)) {
    const cleaned = sanitizeAllowedMenus(allowedMenus, category) ?? [];
    // Admin accounts retain UAC access so administrators cannot lock themselves out
    if (category === 'Admin' && !cleaned.includes('user_control')) {
      return [...cleaned, 'user_control'];
    }
    return cleaned;
  }
  return getDefaultMenusForCategory(category);
}

/** Checks whether a specific module tab is permitted for a given effective menu list. */
export function hasMenuPermission(tab: ModuleTab, effectiveMenus: ModuleTab[]): boolean {
  const governing = resolveGoverningMenuId(tab);
  return effectiveMenus.includes(governing);
}

/** Looks up the display label for any ModuleTab (including auxiliary tabs). */
export function getMenuLabel(tab: ModuleTab): string {
  const governing = resolveGoverningMenuId(tab);
  return MENU_CATALOG.find(item => item.id === governing)?.label || 'Planning Board';
}
