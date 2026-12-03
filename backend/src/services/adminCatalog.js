import { randomBytes } from 'node:crypto';
import { UniqueConstraintError } from 'sequelize';
import { query } from '../config/database.js';
import { Exercise } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { recordAudit } from './activity.js';

const adminExerciseSelect = `
  SELECT id,
    name,
    target_muscle_group AS "targetMuscleGroup",
    CASE
      WHEN lower(equipment) LIKE '%dumbbell%' THEN 'Dumbbells'
      WHEN lower(equipment) LIKE '%barbell%' THEN 'Barbell'
      WHEN lower(equipment) LIKE '%machine%' OR lower(equipment) LIKE '%treadmill%' THEN 'Machine'
      ELSE 'Bodyweight'
    END AS equipment,
    CASE lower(level)
      WHEN 'beginner' THEN 'Beginner'
      WHEN 'intermediate' THEN 'Intermediate'
      WHEN 'advanced' THEN 'Advanced'
      ELSE 'Beginner'
    END AS difficulty,
    media_url AS "mediaUrl",
    instruction AS "formCues"
  FROM public.exercise
  WHERE owner_id IS NULL
`;

export const listCatalog = () => query(`${adminExerciseSelect} ORDER BY lower(name) COLLATE "C"`);

const getCatalogExercise = async (id) => (await query(`${adminExerciseSelect} AND id = $id`, { id }))[0];

const toColumns = (exercise) => ({
  name: exercise.name,
  category: exercise.category,
  level: exercise.difficulty,
  instruction: exercise.formCues,
  equipment: exercise.equipment,
  target_muscle_group: exercise.targetMuscleGroup,
  media_url: exercise.mediaUrl,
});

async function rejectDuplicateName(write) {
  try {
    return await write();
  } catch (error) {
    if (error instanceof UniqueConstraintError) throw new HttpError(409, 'An exercise with that name already exists.');
    throw error;
  }
}

export async function createCatalogExercise(exercise) {
  const slug = exercise.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  const id = `admin-${slug || 'exercise'}-${randomBytes(4).toString('hex')}`;
  await rejectDuplicateName(() => Exercise.create({ ...toColumns(exercise), id, sets: 3, reps: '10 reps' }));
  return getCatalogExercise(id);
}

export async function updateCatalogExercise(id, exercise) {
  const [changes] = await rejectDuplicateName(() => Exercise.update(toColumns(exercise), { where: { id, owner_id: null } }));
  if (!changes) throw notFound('Exercise not found.');
  return getCatalogExercise(id);
}

export async function deleteCatalogExercise(id) {
  const changes = await Exercise.destroy({ where: { id, owner_id: null } });
  if (!changes) throw notFound('Exercise not found.');
}

/** Custom exercises made by members. */
export async function listCustomExercises(q) {
  const rows = await query(`
    SELECT e.id, e.name, e.category, e.level, e.equipment, e.muscle, e.instruction, e.owner_id AS "ownerId",
      u.name AS "ownerName", u.email AS "ownerEmail"
    FROM public.exercise e JOIN auth.user u ON u.id = e.owner_id
    ORDER BY lower(e.name) COLLATE "C" LIMIT 500
  `);
  return rows.filter((row) => !q || row.name.toLowerCase().includes(q) || row.ownerEmail.includes(q)).slice(0, 200);
}

export async function deleteMemberExercise(admin, id) {
  const exercise = await Exercise.findByPk(id);
  if (!exercise?.owner_id) throw notFound('Custom exercise not found.');
  await exercise.destroy();
  await recordAudit(admin, 'exercise.delete', { exerciseId: id, ownerId: exercise.owner_id }, { name: exercise.name });
}
