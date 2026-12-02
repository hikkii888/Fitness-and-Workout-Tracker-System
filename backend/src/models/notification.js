import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Notification = sequelize.define('Notification', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  type: { type: DataTypes.TEXT, allowNull: false },
  title: { type: DataTypes.TEXT, allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false },
  dedupe_key: { type: DataTypes.TEXT, allowNull: false },
  read_at: DataTypes.DATE,
  created_at: DataTypes.DATE,
}, { tableName: 'notification', schema: 'public' });
