import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Exercise = sequelize.define('Exercise', {
  id: { type: DataTypes.TEXT, primaryKey: true },
  name: { type: DataTypes.TEXT, allowNull: false, unique: true },
  category: { type: DataTypes.TEXT, allowNull: false },
  level: { type: DataTypes.TEXT, allowNull: false },
  sets: { type: DataTypes.INTEGER, allowNull: false, validate: { min: 1 } },
  reps: { type: DataTypes.TEXT, allowNull: false },
  instruction: { type: DataTypes.TEXT, allowNull: false },
  equipment: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'No equipment' },
  target_muscle_group: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'Core' },
  muscle: { type: DataTypes.TEXT, allowNull: true },
  media_url: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  owner_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'exercise', schema: 'public' });
