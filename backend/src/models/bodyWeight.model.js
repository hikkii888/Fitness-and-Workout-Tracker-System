import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const BodyWeight = sequelize.define('BodyWeight', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  weight_kg: { type: DataTypes.DOUBLE, allowNull: false },
}, { tableName: 'body_weights' });
