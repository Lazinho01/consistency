import { getTodayISO } from './nutrition';
import type { IntakeTiming, Medication, MedicationLog } from '../types/database';

export const INTAKE_TIMING_LABELS: Record<IntakeTiming, string> = {
  before_meal: 'Pre jela',
  with_meal: 'Uz jelo',
  after_meal: 'Posle jela',
  anytime: 'Bilo kada',
};

export const INTAKE_TIMINGS: IntakeTiming[] = [
  'before_meal',
  'with_meal',
  'after_meal',
  'anytime',
];

export const WEEKDAYS_ISO: { num: number; label: string }[] = [
  { num: 1, label: 'Pon' },
  { num: 2, label: 'Uto' },
  { num: 3, label: 'Sre' },
  { num: 4, label: 'Čet' },
  { num: 5, label: 'Pet' },
  { num: 6, label: 'Sub' },
  { num: 7, label: 'Ned' },
];

export interface SupplementPreset {
  name: string;
  dosage: string;
  intake_timing: IntakeTiming;
  times: string[];
}

export const SUPPLEMENT_PRESETS: SupplementPreset[] = [
  { name: 'Kreatin', dosage: '5g', intake_timing: 'anytime', times: ['12:00'] },
  { name: 'Vitamin D3', dosage: '2000 IU', intake_timing: 'with_meal', times: ['09:00'] },
  { name: 'Magnezijum', dosage: '1 tableta', intake_timing: 'after_meal', times: ['21:00'] },
  { name: 'Omega 3', dosage: '1 kapsula', intake_timing: 'with_meal', times: ['13:00'] },
  { name: 'Vitamin C', dosage: '500 mg', intake_timing: 'after_meal', times: ['09:00'] },
  { name: 'Cink', dosage: '1 tableta', intake_timing: 'after_meal', times: ['20:00'] },
];

export function getIsoWeekday(dateISO: string): number {
  const [y, m, d] = dateISO.split('-').map(Number);
  const jsDay = new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

export function isMedicationActiveOnDate(med: Medication, dateISO: string): boolean {
  if (!med.active) return false;
  if (med.start_date && dateISO < med.start_date) return false;
  if (med.end_date && dateISO > med.end_date) return false;
  const isoDay = getIsoWeekday(dateISO);
  if (Array.isArray(med.days_of_week) && !med.days_of_week.includes(isoDay)) {
    return false;
  }
  return true;
}

export interface ScheduledDose {
  key: string;
  medication: Medication;
  scheduledTime: string;
  log: MedicationLog | null;
  isLate: boolean;
}

export function buildScheduledDosesForDate(
  medications: Medication[],
  logs: MedicationLog[],
  dateISO: string
): ScheduledDose[] {
  const todayISO = getTodayISO();
  const now = new Date();
  const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;

  const logMap = new Map<string, MedicationLog>();
  for (const l of logs) {
    logMap.set(`${l.medication_id}__${l.scheduled_time}`, l);
  }

  const doses: ScheduledDose[] = [];
  for (const med of medications) {
    if (!isMedicationActiveOnDate(med, dateISO)) continue;
    for (const t of med.times || []) {
      const key = `${med.id}__${t}`;
      const log = logMap.get(key) ?? null;
      const isLate = !log && dateISO === todayISO && t < currentHHMM;
      doses.push({
        key,
        medication: med,
        scheduledTime: t,
        log,
        isLate,
      });
    }
  }

  return doses.sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
}
