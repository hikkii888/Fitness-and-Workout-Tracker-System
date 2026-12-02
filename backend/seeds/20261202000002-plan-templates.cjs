// Workout plan templates that admins can assign. Safe to run again: existing templates are left as they are.
const trainingDays = ['Monday', 'Wednesday', 'Friday'];

function createTemplateExercise(templateId, sessionIndex, role, details, experience) {
  const isWorkout = role === 'workout';
  return {
    id: `${templateId}-${sessionIndex + 1}-${role}-${details.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    source: 'ExerciseAPI',
    name: details.name,
    category: details.category,
    level: experience.toLowerCase(),
    equipment: details.equipment,
    primaryMuscles: details.primaryMuscles,
    secondaryMuscles: [],
    instructions: [details.instruction],
    overview: details.instruction,
    sets: isWorkout ? 3 : 1,
    reps: isWorkout ? '10 reps' : '30 sec',
    restSeconds: isWorkout ? 60 : 15,
    role,
    completed: false,
    prescriptionSource: 'Application recommendation',
  };
}

function createTemplatePlan(template, generatedAt) {
  const sessions = template.sessions.map((session, index) => ({
    id: `${template.id}-session-${index + 1}`,
    day: trainingDays[index],
    name: session.name,
    focus: session.focus,
    warmup: [createTemplateExercise(template.id, index, 'warm-up', {
      name: 'Dynamic mobility flow',
      category: 'mobility',
      equipment: 'Bodyweight',
      primaryMuscles: ['full body'],
      instruction: 'Move through a comfortable range of motion and prepare for the session.',
    }, template.experience)],
    exercises: session.exercises.map((exercise) => (
      createTemplateExercise(template.id, index, 'workout', exercise, template.experience)
    )),
    cooldown: [createTemplateExercise(template.id, index, 'cool-down', {
      name: 'Gentle full-body stretch',
      category: 'stretching',
      equipment: 'Bodyweight',
      primaryMuscles: ['full body'],
      instruction: 'Breathe slowly and hold each comfortable stretch without bouncing.',
    }, template.experience)],
  }));
  return {
    profile: {
      goal: template.goal,
      days: '3 days per week',
      experience: template.experience,
    },
    generatedAt,
    recoveryDays: ['Tuesday', 'Thursday', 'Saturday', 'Sunday'],
    templateId: template.id,
    templateName: template.name,
    sessions,
  };
}

const planTemplates = [
  {
    id: 'strength-foundations',
    name: 'Strength Foundations',
    description: 'A beginner-friendly three-day strength routine.',
    goal: 'Build Strength',
    experience: 'Beginner',
    sessions: [
      { name: 'Full Body A', focus: 'Full body strength', exercises: [
        { name: 'Bodyweight Squat', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Sit your hips back and keep your knees tracking over your toes.' },
        { name: 'Incline Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body in a straight line and lower with control.' },
        { name: 'Bird Dog', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Reach opposite arm and leg while keeping your hips level.' },
      ] },
      { name: 'Full Body B', focus: 'Full body strength', exercises: [
        { name: 'Reverse Lunge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Step back softly and keep your front knee stable.' },
        { name: 'Dumbbell Row', category: 'strength', equipment: 'Dumbbells', primaryMuscles: ['latissimus dorsi', 'biceps'], instruction: 'Pull your elbow toward your hip without rounding your back.' },
        { name: 'Dead Bug', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Keep your lower back gently pressed down as you move.' },
      ] },
      { name: 'Full Body C', focus: 'Full body strength', exercises: [
        { name: 'Step-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Plant your whole foot on a stable step and drive through your heel.' },
        { name: 'Wall Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body straight and bring your chest toward the wall.' },
        { name: 'Side Plank', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['obliques'], instruction: 'Keep your hips lifted and your body in a straight line.' },
      ] },
    ],
  },
  {
    id: 'full-body-starter',
    name: 'Full Body Starter',
    description: 'A balanced introductory routine for building consistency.',
    goal: 'Build Muscle',
    experience: 'Beginner',
    sessions: [
      { name: 'Full Body A', focus: 'Full body training', exercises: [
        { name: 'Glute Bridge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['glutes', 'hamstrings'], instruction: 'Press through your heels and squeeze your glutes at the top.' },
        { name: 'Wall Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body straight and lower toward the wall with control.' },
        { name: 'Dead Bug', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Move opposite limbs while keeping your lower back steady.' },
      ] },
      { name: 'Full Body B', focus: 'Full body training', exercises: [
        { name: 'Bodyweight Squat', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Sit your hips back and keep your knees tracking over your toes.' },
        { name: 'Dumbbell Row', category: 'strength', equipment: 'Dumbbells', primaryMuscles: ['latissimus dorsi', 'biceps'], instruction: 'Pull your elbow toward your hip and keep your back neutral.' },
        { name: 'Plank Hold', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Brace your core and keep a steady line from head to heels.' },
      ] },
      { name: 'Full Body C', focus: 'Full body training', exercises: [
        { name: 'Reverse Lunge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Step back softly and maintain balance through the movement.' },
        { name: 'Incline Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body aligned and lower your chest toward the bench.' },
        { name: 'Bird Dog', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Reach opposite arm and leg while keeping your hips level.' },
      ] },
    ],
  },
  {
    id: 'endurance-builder',
    name: 'Endurance Builder',
    description: 'Three weekly sessions combining cardio and simple strength work.',
    goal: 'Improve Endurance',
    experience: 'Intermediate',
    sessions: [
      { name: 'Endurance A', focus: 'Cardio intervals', exercises: [
        { name: 'March in Place', category: 'conditioning', equipment: 'Bodyweight', primaryMuscles: ['cardiovascular system'], instruction: 'Stand tall and alternate lifting your knees at a steady pace.' },
        { name: 'Step-up', category: 'conditioning', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Use a stable step and alternate sides at a controlled rhythm.' },
        { name: 'Plank Hold', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Brace your core and hold a steady position.' },
      ] },
      { name: 'Endurance B', focus: 'Steady-state training', exercises: [
        { name: 'Incline Walk', category: 'conditioning', equipment: 'Machine', primaryMuscles: ['cardiovascular system'], instruction: 'Choose a sustainable pace and maintain relaxed breathing.' },
        { name: 'Bodyweight Squat', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Move smoothly and keep your knees tracking over your toes.' },
        { name: 'Bird Dog', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Reach long while keeping your hips level.' },
      ] },
      { name: 'Endurance C', focus: 'Full body circuit', exercises: [
        { name: 'March in Place', category: 'conditioning', equipment: 'Bodyweight', primaryMuscles: ['cardiovascular system'], instruction: 'Maintain a brisk but controlled marching pace.' },
        { name: 'Reverse Lunge', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Step back softly and alternate legs with control.' },
        { name: 'Wall Push-up', category: 'strength', equipment: 'Bodyweight', primaryMuscles: ['pectoralis major', 'triceps'], instruction: 'Keep your body straight as you press away from the wall.' },
      ] },
    ],
  },
  {
    id: 'mobility-recovery',
    name: 'Mobility & Recovery',
    description: 'Gentle movement sessions focused on mobility and balance.',
    goal: 'Stay Active',
    experience: 'Beginner',
    sessions: [
      { name: 'Mobility A', focus: 'Mobility flow', exercises: [
        { name: 'Hip Hinge', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['hamstrings', 'glutes'], instruction: 'Push your hips back while keeping your spine long.' },
        { name: 'Bird Dog', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['core', 'glutes'], instruction: 'Move slowly and keep your hips level.' },
        { name: 'Calf Raise', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['calves'], instruction: 'Rise onto the balls of your feet and lower with control.' },
      ] },
      { name: 'Mobility B', focus: 'Balance and range of motion', exercises: [
        { name: 'Step-up', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Use a low stable step and move at a comfortable pace.' },
        { name: 'Dead Bug', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['core'], instruction: 'Keep your back relaxed against the floor as you move.' },
        { name: 'Glute Bridge', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['glutes'], instruction: 'Lift your hips gently and lower with control.' },
      ] },
      { name: 'Mobility C', focus: 'Gentle full-body movement', exercises: [
        { name: 'March in Place', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['cardiovascular system'], instruction: 'March gently and keep your posture relaxed.' },
        { name: 'Bodyweight Squat', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['quadriceps', 'glutes'], instruction: 'Use a comfortable range and keep your movement steady.' },
        { name: 'Side Plank', category: 'mobility', equipment: 'Bodyweight', primaryMuscles: ['obliques'], instruction: 'Hold a comfortable position and keep your hips lifted.' },
      ] },
    ],
  },
];

module.exports = {
  async up(queryInterface) {
    const [[{ now }]] = await queryInterface.sequelize.query('SELECT now()');
    await queryInterface.bulkInsert({ tableName: 'admin_workout_plan_template', schema: 'public' }, planTemplates.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      plan: JSON.stringify(createTemplatePlan(template, now.toISOString())),
    })), { ignoreDuplicates: true });
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete({ tableName: 'admin_workout_plan_template', schema: 'public' }, { id: planTemplates.map(({ id }) => id) });
  },
};
