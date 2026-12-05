import type { PrintJobStatus } from '@photo-booth/shared';

/** Which slice of the queue the staff screen is showing. Mirrors the server filter. */
export type FilterTab = 'active' | 'pending_scan' | 'completed' | 'all';

export interface QueueCounts {
  total: number;
  pendingScan: number;
  queued: number;
  completed: number;
}

export interface FilterTabDef {
  id: FilterTab;
  icon: string;
  label: string;
  countKey: keyof QueueCounts;
}

/**
 * The tabs double as the dashboard counters: the old design showed the same four
 * numbers twice (a metric card row plus these tabs), which is what made the page
 * read as cluttered. One row now carries both the filter and the count.
 */
export const FILTER_TABS: readonly FilterTabDef[] = [
  { id: 'active', icon: '🖨️', label: 'รอพิมพ์รูป', countKey: 'queued' },
  { id: 'pending_scan', icon: '⏳', label: 'รอสแกนรับคิว', countKey: 'pendingScan' },
  { id: 'completed', icon: '✅', label: 'พิมพ์เสร็จแล้ว', countKey: 'completed' },
  { id: 'all', icon: '📋', label: 'ทั้งหมด', countKey: 'total' }
] as const;

export type StatusTone = 'queued' | 'pending' | 'done' | 'muted';

export const STATUS_META: Record<PrintJobStatus, { label: string; tone: StatusTone }> = {
  pending_scan: { label: 'รอสแกนรับคิว', tone: 'pending' },
  queued: { label: 'รอพิมพ์รูป', tone: 'queued' },
  printing: { label: 'กำลังพิมพ์ภาพ', tone: 'queued' },
  completed: { label: 'พิมพ์เรียบร้อยแล้ว', tone: 'done' },
  cancelled: { label: 'ยกเลิกรายการแล้ว', tone: 'muted' }
};

/** The one action a staff member should reach for first, given the job status. */
export type StaffActionId = 'scan' | 'print' | 'reprint' | 'complete' | 'requeue' | 'delete';

export const primaryActionFor = (status: PrintJobStatus): StaffActionId | null => {
  switch (status) {
    case 'pending_scan':
      return 'scan';
    case 'queued':
    case 'printing':
      return 'print';
    case 'completed':
      return 'reprint';
    default:
      return null;
  }
};

/** The follow-up action, so a queued job can be closed without hunting a menu. */
export const secondaryActionFor = (status: PrintJobStatus): StaffActionId | null => {
  switch (status) {
    case 'queued':
    case 'printing':
      return 'complete';
    default:
      return null;
  }
};

export const queueLabel = (value: number): string =>
  value > 0 ? `#${String(value).padStart(3, '0')}` : '—';

/* --- How an action is drawn, so a status can never grow a wall of buttons --- */

export type ActionVariant = 'scan' | 'primary' | 'done';

export interface ActionDescriptor {
  label: string;
  variant: ActionVariant;
}

export const PRIMARY_ACTIONS: Partial<Record<StaffActionId, ActionDescriptor>> = {
  scan: { label: 'รับคิว', variant: 'scan' },
  print: { label: 'พิมพ์รูป', variant: 'primary' },
  reprint: { label: 'พิมพ์ซ้ำ', variant: 'primary' }
};

export const SECONDARY_ACTIONS: Partial<Record<StaffActionId, ActionDescriptor>> = {
  complete: { label: 'เสร็จแล้ว', variant: 'done' }
};

/**
 * Everything that is not a one-tap action lives behind the "…" menu. The point
 * is that a staff member never has to pick between four equally loud buttons:
 * the queue is cleared with the two visible buttons and the rare fixes (requeue,
 * delete) stay one click deeper.
 */
export const OVERFLOW_ACTIONS: Record<PrintJobStatus, readonly StaffActionId[]> = {
  pending_scan: ['delete'],
  queued: ['delete'],
  printing: ['delete'],
  completed: ['requeue', 'delete'],
  cancelled: ['delete']
};

export const OVERFLOW_LABELS: Record<StaffActionId, string> = {
  scan: 'รับคิว',
  print: 'พิมพ์รูป',
  reprint: 'พิมพ์ซ้ำ',
  complete: 'ทำเครื่องหมายว่าพิมพ์เสร็จแล้ว',
  requeue: 'ส่งกลับไปรอพิมพ์ใหม่',
  delete: 'ลบรายการคิวนี้'
};

/** Actions rendered as plain buttons next to the photo, for one status. */
export const visibleActionsFor = (status: PrintJobStatus): StaffActionId[] => {
  const primary = primaryActionFor(status);
  const secondary = secondaryActionFor(status);
  const actions: StaffActionId[] = [];
  if (primary && primary in PRIMARY_ACTIONS) actions.push(primary);
  if (secondary && secondary in SECONDARY_ACTIONS) actions.push(secondary);
  return actions;
};

/** How a visible action should be drawn, or undefined when it has no button. */
export const actionDescriptor = (
  action: StaffActionId
): ActionDescriptor | undefined => PRIMARY_ACTIONS[action] ?? SECONDARY_ACTIONS[action];

export const formatClock = (value: string | null | undefined): string =>
  value ? new Date(value).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '';
