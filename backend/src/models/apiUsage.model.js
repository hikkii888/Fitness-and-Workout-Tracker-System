import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const ApiUsage = sequelize.define('ApiUsage', {
  date: { type: DataTypes.DATEONLY, primaryKey: true },
  hit: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  miss: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  stale: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  error: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
}, { tableName: 'api_usage', timestamps: false });
