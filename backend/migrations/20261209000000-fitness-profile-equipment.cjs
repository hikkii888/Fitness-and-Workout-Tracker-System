// Lets a member say they have no equipment: 'none' limits plans and suggestions to bodyweight exercises.
const up = `
  ALTER TABLE public.user_fitness_profile
    ADD COLUMN equipment TEXT NOT NULL DEFAULT 'any' CHECK (equipment IN ('any', 'none'));
`;
const down = 'ALTER TABLE public.user_fitness_profile DROP COLUMN equipment;';

module.exports = {
  up: ({ sequelize }) => sequelize.query(up),
  down: ({ sequelize }) => sequelize.query(down),
};
