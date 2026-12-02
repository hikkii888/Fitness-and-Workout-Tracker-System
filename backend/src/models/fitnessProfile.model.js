import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const FitnessProfile = sequelize.define('FitnessProfile', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' } },
  goal: { type: DataTypes.TEXT, allowNull: false },
  days: { type: DataTypes.TEXT, allowNull: false },
  experience: { type: DataTypes.TEXT, allowNull: false },
  split: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'auto' },
}, { tableName: 'user_fitness_profiles' });
