import { dbNow, query, readDatabaseTime, sequelize } from '../config/database.js';
import { FitnessProfile, PlanAssignment, PlanTemplate, WorkoutPlan } from '../models/index.js';
import { DAY_MS, WEEKDAY_NAMES } from '../utils/constants.js';
import { currentUtcWeekStart, utcDateKey } from '../utils/dates.js';
import { notFound } from '../utils/HttpError.js';
import { findUserById, isAdminUser } from './user.js';
import { listWorkouts } from './workout.js';

export async function listPlanTemplates() {
  const templates = await PlanTemplate.findAll({ order: sequelize.literal('lower(name) COLLATE "C"') });
  return templates.map(({ id, name, description, plan }) => ({
    id,
    name,
    description,
    goal: plan.profile.goal,
    days: plan.profile.days,
    experience: plan.profile.experience,
  }));
}

function getClientWeekDay(startedAt, currentDate) {
  const elapsedDays = Math.max(0, Math.floor((currentDate.getTime() - startedAt.getTime()) / DAY_MS));
  return `Week ${Math.floor(elapsedDays / 7) + 1} · Day ${(elapsedDays % 7) + 1}`;
}

/** Every member with their plan progress. Admins are not listed as clients. */
export async function listClients() {
  const rows = (await query(`
    SELECT u.id, u.name, u.email, u.is_admin,
      a.template_id AS "templateId",
      t.name AS "templateName",
      COALESCE(a.assigned_at, p.updated_at) AS "planStartedAt",
      p.plan,
      (SELECT MAX(s.date) FROM public.workout_session s WHERE s.user_id = u.id) AS "lastActive"
    FROM auth.user u
    LEFT JOIN public.user_plan_assignment a ON a.user_id = u.id
    LEFT JOIN public.admin_workout_plan_template t ON t.id = a.template_id
    LEFT JOIN public.user_generated_workout_plan p ON p.user_id = u.id
  `))
    .filter((row) => !isAdminUser(row))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const currentDate = await readDatabaseTime();
  const weekStart = currentUtcWeekStart(currentDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  const workoutDatesByUser = new Map();
  for (const workout of await query(`
    SELECT user_id AS "userId", to_char(date AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "workoutDate"
    FROM public.workout_session
    WHERE date >= $weekStart AND date < $weekEnd
  `, { weekStart, weekEnd })) {
    if (!workoutDatesByUser.has(workout.userId)) workoutDatesByUser.set(workout.userId, new Set());
    workoutDatesByUser.get(workout.userId).add(workout.workoutDate);
  }

  return rows.map((row) => {
    const { plan } = row;
    const sessions = Array.isArray(plan?.sessions) ? plan.sessions : [];
    const completedDates = workoutDatesByUser.get(row.id) || new Set();
    const scheduledDays = sessions.map((session) => session.day);
    const completedThisWeek = scheduledDays.reduce((count, day) => {
      const dayIndex = WEEKDAY_NAMES.indexOf(day);
      if (dayIndex < 0) return count;
      const scheduledDate = new Date(weekStart);
      scheduledDate.setUTCDate(scheduledDate.getUTCDate() + dayIndex);
      return count + Number(completedDates.has(utcDateKey(scheduledDate)));
    }, 0);
    const hasPlan = sessions.length > 0;
    const lastActiveTime = row.lastActive?.getTime() ?? Number.NaN;
    const isActive = !Number.isNaN(lastActiveTime)
      && currentDate.getTime() - lastActiveTime <= 30 * DAY_MS;
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      assignedPlanId: row.templateId || plan?.templateId || null,
      assignedPlan: row.templateName
        || plan?.templateName
        || (hasPlan ? `${plan.profile?.goal || 'Personalized'} plan` : null),
      hasPlan,
      currentWeekDay: hasPlan ? getClientWeekDay(row.planStartedAt, currentDate) : null,
      lastActive: row.lastActive?.toISOString() ?? null,
      status: isActive ? 'Active' : 'Inactive',
      scheduledThisWeek: sessions.length,
      completedThisWeek,
      completionRate: sessions.length ? Math.round((completedThisWeek / sessions.length) * 100) : 0,
    };
  });
}

export async function getOverview() {
  const clients = await listClients();
  const assignedClients = clients.filter((client) => client.hasPlan);
  const weeklyScheduled = assignedClients.reduce((total, client) => total + client.scheduledThisWeek, 0);
  const weeklyCompleted = assignedClients.reduce((total, client) => total + client.completedThisWeek, 0);
  const activeClients = assignedClients.filter((client) => client.status === 'Active').length;
  const [totals] = await query(`
    SELECT
      (SELECT COUNT(*) FROM auth.user)::int AS users,
      (SELECT COUNT(*) FROM public.workout_session)::int AS workouts,
      (SELECT COUNT(*) FROM public.exercise)::int AS exercises,
      (SELECT COUNT(*) FROM public.workout_session
        WHERE date >= ((now() AT TIME ZONE 'UTC')::date - 6)::timestamp AT TIME ZONE 'UTC')::int AS "workoutsLast7Days",
      (SELECT COUNT(*) FROM public.exercise WHERE owner_id IS NULL)::int AS "totalExercises",
      (SELECT COUNT(*) FROM public.admin_workout_plan_template)::int AS "totalWorkoutPlans"
  `);
  return {
    ...totals,
    activeClients,
    assignedClients: assignedClients.length,
    weeklyScheduled,
    weeklyCompleted,
    weeklyCompletionRate: weeklyScheduled ? Math.round((weeklyCompleted / weeklyScheduled) * 100) : 0,
  };
}

async function getClient(userId) {
  const client = (await listClients()).find((item) => item.id === userId);
  if (!client) throw notFound('Client not found.');
  return client;
}

export async function getClientProgress(userId) {
  const client = await getClient(userId);
  return { client, workouts: (await listWorkouts(userId)).slice(0, 10) };
}

export async function assignPlan(userId, templateId, adminUserId) {
  const user = await findUserById(userId);
  if (!user || isAdminUser(user)) throw notFound('Client not found.');
  const template = await PlanTemplate.findByPk(templateId);
  if (!template) throw notFound('Workout plan template not found.');

  const plan = { ...template.plan, generatedAt: (await readDatabaseTime()).toISOString(), templateId: template.id, templateName: template.name };
  for (const session of plan.sessions) {
    for (const exercise of [...session.warmup, ...session.exercises, ...session.cooldown]) {
      exercise.completed = false;
    }
  }
  const { goal, days, experience } = plan.profile;
  await sequelize.transaction(async (transaction) => {
    // The member's training split, if any, is kept.
    await FitnessProfile.bulkCreate([{ user_id: userId, goal, days, experience }], {
      updateOnDuplicate: ['goal', 'days', 'experience'], transaction,
    });
    await WorkoutPlan.upsert({ user_id: userId, plan }, { transaction });
    await PlanAssignment.upsert({
      user_id: userId, template_id: template.id, assigned_by: adminUserId, assigned_at: dbNow,
    }, { transaction });
  });
  return getClient(userId);
}
