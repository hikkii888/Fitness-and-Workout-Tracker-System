import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const WorkoutExercise = sequelize.define('WorkoutExercise', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  session_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'workout_session', schema: 'public' }, key: 'id' } },
  exercise_name: { type: DataTypes.TEXT, allowNull: false },
  exercise_id: { type: DataTypes.TEXT, allowNull: true },
  category: { type: DataTypes.TEXT, allowNull: true },
  muscles: { type: DataTypes.TEXT, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true },
  superset_group: { type: DataTypes.TEXT, allowNull: true },
}, { tableName: 'session_exercise', schema: 'public' });
