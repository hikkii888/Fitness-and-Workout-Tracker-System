import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const BodyWeight = sequelize.define('BodyWeight', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  weight_kg: { type: DataTypes.DOUBLE, allowNull: false },
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'body_weight', schema: 'public' });
