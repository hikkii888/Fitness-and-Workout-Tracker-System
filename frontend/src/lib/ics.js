// Builds an iCalendar (.ics) file with weekly workout events and an alarm before each one.
// Phone and desktop calendars (Google, Apple, Outlook) ring the alarm even when the app is closed.

const BYDAY = { Monday: 'MO', Tuesday: 'TU', Wednesday: 'WE', Thursday: 'TH', Friday: 'FR', Saturday: 'SA', Sunday: 'SU' };
const WEEKDAYS = Object.keys(BYDAY);

function escapeText(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Lines longer than 75 characters are folded with CRLF + space (RFC 5545).
function fold(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let index = 75; index < line.length; index += 74) parts.push(` ${line.slice(index, index + 74)}`);
  return parts.join('\r\n');
}

const pad = (value) => String(value).padStart(2, '0');
const stamp = (date) => `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;

/** The first date on or after `from` that falls on one of `weekdays`, at local `time` ("HH:MM"). */
export function firstOccurrence(weekdays, time, from = new Date()) {
  const [hours, minutes] = time.split(':').map(Number);
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset, hours, minutes);
    if (weekdays.includes(WEEKDAYS[(date.getDay() + 6) % 7]) && date >= from) return date;
  }
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7, hours, minutes);
  return date;
}

/**
 * events: [{ uid, title, description, weekdays: ['Monday', ...], time: 'HH:MM', durationMinutes, alarmMinutes }]
 * Times are "floating" local times, so they stay at the same clock time wherever the calendar is.
 */
export function buildIcs(events, { now = new Date(), calendarName = 'Form workouts' } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Form Fitness Tracker//Workout schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  for (const event of events) {
    const weekdays = event.weekdays.filter((day) => BYDAY[day]);
    if (!weekdays.length || !/^\d{2}:\d{2}$/.test(event.time || '')) continue;
    const start = firstOccurrence(weekdays, event.time, now);
    const local = `${start.getFullYear()}${pad(start.getMonth() + 1)}${pad(start.getDate())}T${pad(start.getHours())}${pad(start.getMinutes())}00`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeText(event.uid)}@form-fitness`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${local}`,
      `DURATION:PT${Math.max(5, Math.round(event.durationMinutes || 45))}M`,
      `RRULE:FREQ=WEEKLY;BYDAY=${weekdays.map((day) => BYDAY[day]).join(',')}`,
      `SUMMARY:${escapeText(event.title)}`,
      `DESCRIPTION:${escapeText(event.description || '')}`,
    );
    if (event.alarmMinutes !== null && event.alarmMinutes !== undefined) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(`Time to exercise: ${event.title}`)}`,
        `TRIGGER:-PT${Math.max(0, Math.round(event.alarmMinutes))}M`,
        'END:VALARM',
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
