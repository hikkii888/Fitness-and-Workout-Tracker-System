import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Event = sequelize.define('Event', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  type: { type: DataTypes.TEXT, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  data: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
}, { tableName: 'events', timestamps: false });
