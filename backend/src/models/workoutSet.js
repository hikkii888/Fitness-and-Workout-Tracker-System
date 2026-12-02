import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const WorkoutSet = sequelize.define('WorkoutSet', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  session_exercise_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'session_exercise', schema: 'public' }, key: 'id' } },
  position: { type: DataTypes.INTEGER, allowNull: false },
  completed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  reps: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, validate: { min: 0 } },
  weight_kg: DataTypes.DOUBLE,
  duration_seconds: DataTypes.INTEGER,
  rpe: { type: DataTypes.DOUBLE, allowNull: true, validate: { min: 1, max: 10 } },
}, { tableName: 'workout_set', schema: 'public' });
