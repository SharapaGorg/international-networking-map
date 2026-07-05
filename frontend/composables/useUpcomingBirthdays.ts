import { computed, type Ref } from "vue";
import type { Person } from "~/types";

export interface UpcomingBirthday {
  person: Person;
  nextDate: Date;
  daysUntil: number;
}

export function nextBirthday(birthday: string, today: Date): { nextDate: Date; daysUntil: number } {
  const [, month, day] = birthday.split("-").map(Number);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let next = new Date(today.getFullYear(), month - 1, day);
  if (next < t) next = new Date(today.getFullYear() + 1, month - 1, day);
  const daysUntil = Math.round((next.getTime() - t.getTime()) / 86400000);
  return { nextDate: next, daysUntil };
}

export function useUpcomingBirthdays(people: Ref<Person[]>, limit = 5, today: Date = new Date()) {
  return computed<UpcomingBirthday[]>(() =>
    people.value
      .filter((p) => !!p.birthday)
      .map((p) => ({ person: p, ...nextBirthday(p.birthday as string, today) }))
      .sort((a, b) => a.daysUntil - b.daysUntil)
      .slice(0, limit),
  );
}
