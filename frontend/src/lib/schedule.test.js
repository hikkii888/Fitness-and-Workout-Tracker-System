import assert from 'node:assert/strict';
import { test } from 'node:test';
import { challengeProgress } from './challenge.js';
import { buildIcs, firstOccurrence } from './ics.js';
import { neglectedMuscleGroups, upcomingDays } from './upcoming.js';

const saturday = new Date(2026, 10, 28, 9); // Sat 28 Nov 2026

test('upcoming days combine plan sessions and scheduled routines', () => {
  const days = upcomingDays({
    today: saturday,
    days: 4,
    planSessions: [{ id: 's1', day: 'Monday', name: 'Push', exercises: [1, 2, 3] }],
    routines: [
      { id: 1, name: 'Evening legs', days: ['Sunday', 'Monday'], time: '18:00', exercises: [1, 2] },
      { id: 2, name: 'Morning core', days: ['Monday'], time: '07:00', exercises: [1] },
    ],
    workouts: [{ date: '2026-11-28T10:00:00' }],
  });
  assert.deepEqual(days.map((day) => day.weekday), ['Saturday', 'Sunday', 'Monday', 'Tuesday']);
  assert.equal(days[0].isToday, true);
  assert.equal(days[0].done, true);
  assert.equal(days[1].isTomorrow, true);
  assert.deepEqual(days[1].items.map((item) => item.name), ['Evening legs']);
  assert.deepEqual(days[2].items.map((item) => item.name), ['Morning core', 'Evening legs', 'Push'], 'sorted by time, untimed last');
  assert.deepEqual(days[3].items, []);
});

test('neglected muscles: never trained first, then longest ago', () => {
  const workouts = [
    { date: '2026-11-27T10:00:00', exercises: [{ name: 'Bench Press', sets: [{ completed: true }] }] },
    { date: '2026-11-20T10:00:00', exercises: [{ name: 'Seated Row', sets: [{ completed: true }] }] },
  ];
  const groups = neglectedMuscleGroups(workouts, saturday, 12);
  assert.ok(groups.slice(0, 8).every((group) => group.daysSince === Number.POSITIVE_INFINITY));
  assert.equal(groups[0].id, 'quadriceps', 'bigger untrained groups first');
  const trained = groups.filter((group) => Number.isFinite(group.daysSince));
  assert.deepEqual(trained.map((group) => [group.id, group.daysSince]), [['back', 8], ['biceps', 8], ['chest', 1], ['triceps', 1]]);
});

test('30-day goal progress, pace, and calendar', () => {
  const goal = { targetWorkouts: 12, lengthDays: 30, startDate: '2026-11-19' };
  const workouts = ['2026-11-19', '2026-11-21', '2026-11-24', '2026-11-26', '2026-11-28', '2026-10-01'].map((key) => ({ date: `${key}T10:00:00` }));
  const progress = challengeProgress(goal, workouts, saturday);
  assert.equal(progress.done, 5, 'workouts before the start do not count');
  assert.equal(progress.daysElapsed, 10);
  assert.equal(progress.daysLeft, 20);
  assert.equal(progress.status, 'active');
  assert.equal(progress.onTrack, true);
  assert.equal(progress.neededPerWeek, 2.5);
  assert.equal(progress.calendar.length, 30);
  assert.equal(progress.calendar.find((day) => day.isToday).count, 1);
  assert.equal(challengeProgress({ ...goal, targetWorkouts: 5 }, workouts, saturday).status, 'complete');
  assert.equal(challengeProgress(goal, [], new Date(2027, 0, 5)).status, 'expired');
});

test('calendar file has weekly events with alarms', () => {
  assert.equal(firstOccurrence(['Tuesday'], '18:30', saturday).getDate(), 1, 'next Tuesday is 1 Dec');
  const ics = buildIcs([{ uid: 'routine-1', title: 'Leg day, heavy', description: 'Squats; lunges', weekdays: ['Tuesday', 'Saturday'], time: '18:30', durationMinutes: 50, alarmMinutes: 15 }], { now: saturday });
  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261128T183000\r\n/, 'starts today because Saturday 18:30 is still ahead');
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=TU,SA\r\n/);
  assert.match(ics, /SUMMARY:Leg day\\, heavy\r\n/);
  assert.match(ics, /DESCRIPTION:Squats\\; lunges\r\n/);
  assert.match(ics, /TRIGGER:-PT15M\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.doesNotMatch(buildIcs([{ uid: 'x', title: 'No days', weekdays: [], time: '18:00' }]), /BEGIN:VEVENT/);
});
