import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const BodyMeasurement = sequelize.define('BodyMeasurement', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  waist_cm: DataTypes.DOUBLE,
  chest_cm: DataTypes.DOUBLE,
  hips_cm: DataTypes.DOUBLE,
  arm_cm: DataTypes.DOUBLE,
  thigh_cm: DataTypes.DOUBLE,
  neck_cm: DataTypes.DOUBLE,
  body_fat_pct: DataTypes.DOUBLE,
  created_at: DataTypes.DATE,
  updated_at: DataTypes.DATE,
}, { tableName: 'body_measurement', schema: 'public' });
