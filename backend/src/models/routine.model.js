import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Routine = sequelize.define('Routine', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  name: { type: DataTypes.TEXT, allowNull: false },
  notes: { type: DataTypes.TEXT, allowNull: true },
  exercises: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  days: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  time: { type: DataTypes.TEXT, allowNull: true },
}, { tableName: 'user_routines' });
