import { isNonEmptyString } from '../utils/validation.js';

const adminExerciseMuscleGroups = new Set(['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Cardio']);
const adminExerciseEquipment = new Set(['Bodyweight', 'Dumbbells', 'Barbell', 'Machine']);
const adminExerciseLevels = new Set(['Beginner', 'Intermediate', 'Advanced']);

function normalizeAdminExercise(body) {
  const {
    name,
    targetMuscleGroup,
    equipment,
    difficulty,
    mediaUrl = '',
    formCues,
  } = body;
  if (!isNonEmptyString(name)
    || !adminExerciseMuscleGroups.has(targetMuscleGroup)
    || !adminExerciseEquipment.has(equipment)
    || !adminExerciseLevels.has(difficulty)
    || !isNonEmptyString(formCues, 1000)
    || typeof mediaUrl !== 'string'
    || mediaUrl.trim().length > 2000) {
    return null;
  }
  const trimmedMediaUrl = mediaUrl.trim();
  if (trimmedMediaUrl) {
    try {
      const parsedUrl = new URL(trimmedMediaUrl);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) return null;
    } catch {
      return null;
    }
  }
  const category = ['Chest', 'Back', 'Shoulders', 'Arms'].includes(targetMuscleGroup)
    ? 'Upper body'
    : targetMuscleGroup === 'Legs' ? 'Lower body' : targetMuscleGroup;
  return {
    name: name.trim(),
    targetMuscleGroup,
    equipment,
    difficulty,
    mediaUrl: trimmedMediaUrl,
    formCues: formCues.trim(),
    category,
  };
}

export function validateAdminExercise(body) {
  const value = normalizeAdminExercise(body);
  return value ? { value } : { error: 'Provide a valid exercise name, target muscle group, equipment, difficulty, media URL, and form cues.' };
}
validateAdminExercise.fields = ['name', 'targetMuscleGroup', 'equipment', 'difficulty', 'mediaUrl', 'formCues'];

const customExerciseFieldNames = ['id', 'name', 'category', 'level', 'sets', 'reps', 'instruction', 'equipment', 'muscle'];

function customExerciseError(body) {
  const { name, category, level, sets, reps, instruction, equipment = 'No equipment', muscle = null } = body;
  if (!isNonEmptyString(name, 80)) return 'Exercise name must be 1 to 80 characters.';
  if (!isNonEmptyString(category, 40)) return 'Choose a category.';
  if (!isNonEmptyString(level, 40)) return 'Choose a difficulty level.';
  if (!Number.isInteger(sets) || sets < 1 || sets > 20) return 'Sets must be a whole number from 1 to 20.';
  if (!isNonEmptyString(reps, 40)) return 'Enter a rep or time target, e.g. "10 reps" or "30 sec".';
  if (!isNonEmptyString(instruction, 1000)) return 'Add a short instruction (up to 1000 characters).';
  if (!isNonEmptyString(equipment, 60)) return 'Equipment must be 1 to 60 characters.';
  if (muscle !== null && !isNonEmptyString(muscle, 60)) return 'Target muscle must be up to 60 characters.';
  return null;
}

function customExerciseFields({ name, category, level, sets, reps, instruction, equipment = 'No equipment', muscle = null }) {
  return {
    name: name.trim(),
    category: category.trim(),
    level: level.trim(),
    sets,
    reps: reps.trim(),
    instruction: instruction.trim(),
    equipment: equipment.trim(),
    muscle: muscle?.trim() || null,
  };
}

export function validateCustomExercise(body) {
  const error = customExerciseError(body);
  return error ? { error } : { value: customExerciseFields(body) };
}
// The edit form sends the whole exercise back; its id and flags are not stored.
validateCustomExercise.fields = [...customExerciseFieldNames, 'isCustom', 'isFavorite', 'isAdded'];

export function validateNewCustomExercise(body) {
  const result = validateCustomExercise(body);
  if (result.error) return result;
  if (body.id !== undefined && !isNonEmptyString(body.id, 80)) return { error: 'Exercise id must be 1 to 80 characters.' };
  return { value: { ...result.value, id: body.id?.trim() } };
}
validateNewCustomExercise.fields = customExerciseFieldNames;

export function validateExternalExercise(body) {
  const { externalId, name, category, level, equipment = 'No equipment', instruction, muscle = null } = body;
  if (!isNonEmptyString(externalId, 160) || !isNonEmptyString(name) || !isNonEmptyString(category, 60)
    || !isNonEmptyString(level, 40) || !isNonEmptyString(equipment, 100) || !isNonEmptyString(instruction, 500)
    || (muscle !== null && !isNonEmptyString(muscle, 100))) {
    return { error: 'Provide a valid external exercise id, name, category, level, equipment, and instruction.' };
  }
  return {
    value: {
      id: `exerciseapi:${externalId.trim()}`,
      name: name.trim(),
      category: category.trim(),
      level: level.trim(),
      instruction: instruction.trim(),
      equipment: equipment.trim(),
      muscle: muscle?.trim() || null,
    },
  };
}
validateExternalExercise.fields = ['externalId', 'name', 'category', 'level', 'equipment', 'instruction', 'muscle'];
