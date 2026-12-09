import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const FitnessProfile = sequelize.define('FitnessProfile', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  goal: { type: DataTypes.TEXT, allowNull: false },
  days: { type: DataTypes.TEXT, allowNull: false },
  experience: { type: DataTypes.TEXT, allowNull: false },
  split: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'auto' },
  // 'none': the member has no equipment, so plans and suggestions use bodyweight exercises only.
  equipment: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'any' },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'user_fitness_profile', schema: 'public' });
