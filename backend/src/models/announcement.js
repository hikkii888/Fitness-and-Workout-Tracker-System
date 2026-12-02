import { DataTypes, literal } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Announcement = sequelize.define('Announcement', {
  id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: literal('gen_random_uuid()::text') },
  title: { type: DataTypes.TEXT, allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false },
  level: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'info', validate: { isIn: [['info', 'success', 'warning']] } },
  starts_at: { type: DataTypes.DATE, allowNull: false },
  ends_at: DataTypes.DATE,
  created_by: { type: DataTypes.TEXT, allowNull: false },
  updated_at: DataTypes.DATE,
  created_at: DataTypes.DATE,
}, { tableName: 'announcement', schema: 'admin' });
