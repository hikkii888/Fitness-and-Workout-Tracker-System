// The shared starter catalog. Safe to run again: existing exercises are left as they are.
const seedExercises = [
  ['squat', 'Bodyweight Squat', 'Lower body', 'Beginner', 3, '10 reps', 'Keep your chest lifted and knees tracking over your toes.', 'Bodyweight', 'Legs'],
  ['push-up', 'Incline Push-up', 'Upper body', 'Beginner', 3, '8 reps', 'Keep your body in a straight line as you lower your chest toward the bench.', 'Bodyweight', 'Chest'],
  ['bridge', 'Glute Bridge', 'Lower body', 'Beginner', 3, '12 reps', 'Press through your heels and squeeze your glutes at the top.', 'Bodyweight', 'Legs'],
  ['bird-dog', 'Bird Dog', 'Core', 'Beginner', 2, '10 / side', 'Reach opposite arm and leg long while keeping your hips level.', 'Bodyweight', 'Core'],
  ['lunge', 'Reverse Lunge', 'Lower body', 'Intermediate', 3, '8 / side', 'Step back softly and keep your front knee stacked over your ankle.', 'Bodyweight', 'Legs'],
  ['row', 'Dumbbell Row', 'Upper body', 'Beginner', 3, '10 / side', 'Pull your elbow toward your hip without rounding your back.', 'Dumbbells', 'Back'],
  ['plank', 'Plank Hold', 'Core', 'Intermediate', 3, '30 sec', 'Brace your core and keep a long, steady line from head to heels.', 'Bodyweight', 'Core'],
  ['dead-bug', 'Dead Bug', 'Core', 'Beginner', 3, '8 / side', 'Keep your lower back gently pressed down as you extend opposite limbs.', 'Bodyweight', 'Core'],
  ['calf-raise', 'Calf Raise', 'Lower body', 'Beginner', 3, '12 reps', 'Rise onto the balls of your feet, pause, and lower with control.', 'Bodyweight', 'Legs'],
  ['wall-push-up', 'Wall Push-up', 'Upper body', 'Beginner', 3, '10 reps', 'Keep your body straight and bring your chest toward the wall.', 'Bodyweight', 'Chest'],
  ['shoulder-press', 'Dumbbell Shoulder Press', 'Upper body', 'Intermediate', 3, '8 reps', 'Press overhead without arching your lower back.', 'Dumbbells', 'Shoulders'],
  ['step-up', 'Step-up', 'Lower body', 'Beginner', 3, '8 / side', 'Plant your whole foot on a stable step and drive through your front heel.', 'Bodyweight', 'Legs'],
  ['side-plank', 'Side Plank', 'Core', 'Intermediate', 2, '20 sec / side', 'Keep your hips lifted and your body in a straight line.', 'Bodyweight', 'Core'],
  ['march', 'March in Place', 'Cardio', 'Beginner', 3, '30 sec', 'Stand tall and alternate lifting your knees at a comfortable pace.', 'Bodyweight', 'Cardio'],
  ['hinge', 'Hip Hinge', 'Lower body', 'Beginner', 3, '10 reps', 'Push your hips back while keeping your spine long and knees soft.', 'Bodyweight', 'Legs'],
];

const seedMuscles = {
  squat: 'Legs', 'push-up': 'Chest', bridge: 'Glutes', 'bird-dog': 'Core', lunge: 'Legs', row: 'Back',
  plank: 'Core', 'dead-bug': 'Core', 'calf-raise': 'Calves', 'wall-push-up': 'Chest', 'shoulder-press': 'Shoulders',
  'step-up': 'Legs', 'side-plank': 'Core', march: 'Full body', hinge: 'Hamstrings',
};

module.exports = {
  async up(queryInterface) {
    await queryInterface.bulkInsert({ tableName: 'exercise', schema: 'public' }, seedExercises.map(
      ([id, name, category, level, sets, reps, instruction, equipment, targetMuscleGroup]) => ({
        id, name, category, level, sets, reps, instruction, equipment, target_muscle_group: targetMuscleGroup, muscle: seedMuscles[id],
      }),
    ), { ignoreDuplicates: true });
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete({ tableName: 'exercise', schema: 'public' }, { id: seedExercises.map(([id]) => id) });
  },
};
