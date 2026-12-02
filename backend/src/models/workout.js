import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Workout = sequelize.define('Workout', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  name: { type: DataTypes.TEXT, allowNull: false },
  date: { type: DataTypes.DATE, allowNull: false },
  duration: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1 } },
  status: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'Completed' },
  difficulty: { type: DataTypes.TEXT, allowNull: true },
  felt_pain: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  notes: { type: DataTypes.TEXT, allowNull: true },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'workout_session', schema: 'public' });
