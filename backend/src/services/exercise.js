import { randomBytes } from 'node:crypto';
import { UniqueConstraintError } from 'sequelize';
import { query, sequelize } from '../config/database.js';
import { Exercise, FavoriteExercise, PlanExercise } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { likePattern } from '../utils/validation.js';

/** Shared exercises plus the user's own custom exercises. */
export function listExercises(userId, { search = '', category = '', level = '', equipment = '' } = {}, transaction = undefined) {
  return query(`
    SELECT e.id, e.name, e.category, e.level, e.sets, e.reps, e.instruction, e.equipment, e.muscle,
      e.owner_id IS NOT NULL AS "isCustom",
      EXISTS (SELECT 1 FROM public.user_favorite_exercise f WHERE f.user_id = $userId AND f.exercise_id = e.id) AS "isFavorite",
      EXISTS (SELECT 1 FROM public.user_plan_exercise p WHERE p.user_id = $userId AND p.exercise_id = e.id) AS "isAdded"
    FROM public.exercise e
    WHERE (e.owner_id IS NULL OR e.owner_id = $userId)
      AND ($search = '' OR e.name ILIKE $like OR e.category ILIKE $like OR e.level ILIKE $like OR e.muscle ILIKE $like)
      AND ($category = '' OR e.category = $category)
      AND ($level = '' OR e.level = $level)
      AND ($equipment = '' OR e.equipment = $equipment)
    ORDER BY e.category COLLATE "C", e.name COLLATE "C"
  `, { userId, search, like: likePattern(search), category, level, equipment }, transaction);
}

export async function getExercise(userId, exerciseId, transaction = undefined) {
  const exercise = (await listExercises(userId, {}, transaction)).find((item) => item.id === exerciseId);
  if (!exercise) throw notFound('Exercise not found.');
  return exercise;
}

async function rejectDuplicateName(write) {
  try {
    return await write();
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new HttpError(409, 'An exercise with that name already exists in the catalog. Try a different name.');
    }
    throw error;
  }
}

export async function createCustomExercise(userId, { id, ...fields }) {
  const exerciseId = id || `custom-${randomBytes(8).toString('hex')}`;
  await rejectDuplicateName(() => Exercise.create({ ...fields, id: exerciseId, owner_id: userId }));
  return getExercise(userId, exerciseId);
}

export async function updateCustomExercise(userId, exerciseId, fields) {
  const [changes] = await rejectDuplicateName(() => Exercise.update(fields, { where: { id: exerciseId, owner_id: userId } }));
  if (!changes) throw notFound('Exercise not found.');
  return getExercise(userId, exerciseId);
}

export async function deleteCustomExercise(userId, exerciseId) {
  const changes = await Exercise.destroy({ where: { id: exerciseId, owner_id: userId } });
  if (!changes) throw notFound('Exercise not found.');
}

// Favorites and the saved list work the same way on different link tables.
async function link(Model, userId, exerciseId) {
  const [exercise] = await query('SELECT id FROM public.exercise WHERE id = $exerciseId AND (owner_id IS NULL OR owner_id = $userId)', { exerciseId, userId });
  if (!exercise) throw notFound('Exercise not found.');
  await Model.findOrCreate({ where: { user_id: userId, exercise_id: exerciseId } });
}
const unlink = (Model, userId, exerciseId) => Model.destroy({ where: { user_id: userId, exercise_id: exerciseId } });

export const listFavorites = async (userId) => (await listExercises(userId)).filter((exercise) => exercise.isFavorite);
export const addFavorite = (userId, exerciseId) => link(FavoriteExercise, userId, exerciseId);
export const removeFavorite = (userId, exerciseId) => unlink(FavoriteExercise, userId, exerciseId);

export const listPlanExercises = async (userId) => (await listExercises(userId)).filter((exercise) => exercise.isAdded);
export const addPlanExercise = (userId, exerciseId) => link(PlanExercise, userId, exerciseId);
export const removePlanExercise = (userId, exerciseId) => unlink(PlanExercise, userId, exerciseId);

/**
 * Saves an ExerciseAPI.dev exercise into the shared local catalog (catalog metadata only)
 * and links it to the current user's saved list or favorites.
 */
function importExternalExercise(Model, userId, { id, name, ...fields }) {
  return sequelize.transaction(async (transaction) => {
    const find = (column, value) => query(
      `SELECT id FROM public.exercise WHERE ${column} = $value AND (owner_id IS NULL OR owner_id = $userId)`,
      { value, userId },
      transaction,
    );
    let [exercise] = await find('id', id);
    if (!exercise) [exercise] = await find('name', name);
    if (!exercise) {
      const nameTaken = await Exercise.count({ where: { name }, transaction });
      // Another user may be saving the same exercise right now; then theirs is used.
      await Exercise.bulkCreate([{
        ...fields, id, name: nameTaken ? `${name} (ExerciseAPI)` : name, sets: 3, reps: '10 reps',
      }], { ignoreDuplicates: true, transaction });
      exercise = { id };
    }
    const [, added] = await Model.findOrCreate({ where: { user_id: userId, exercise_id: exercise.id }, transaction });
    return { exercise: await getExercise(userId, exercise.id, transaction), added };
  });
}

export const importPlanExercise = (userId, exercise) => importExternalExercise(PlanExercise, userId, exercise);
export const importFavorite = (userId, exercise) => importExternalExercise(FavoriteExercise, userId, exercise);
