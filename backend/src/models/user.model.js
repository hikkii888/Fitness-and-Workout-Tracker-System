import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.TEXT, allowNull: false, validate: { len: [2, 100] } },
  email: { type: DataTypes.TEXT, allowNull: false, unique: true, validate: { isLowercase: true } },
  password_salt: { type: DataTypes.TEXT, allowNull: true },
  password_hash: { type: DataTypes.TEXT, allowNull: false },
  age: { type: DataTypes.INTEGER, allowNull: true, validate: { min: 13, max: 120 } },
  gender: { type: DataTypes.TEXT, allowNull: true },
  avatar_data_url: { type: DataTypes.TEXT, allowNull: true },
  phone: { type: DataTypes.TEXT, allowNull: true },
  address_line1: { type: DataTypes.TEXT, allowNull: true },
  address_line2: { type: DataTypes.TEXT, allowNull: true },
  city: { type: DataTypes.TEXT, allowNull: true },
  region: { type: DataTypes.TEXT, allowNull: true },
  postal_code: { type: DataTypes.TEXT, allowNull: true },
  country: { type: DataTypes.TEXT, allowNull: true },
  units: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'kg', validate: { isIn: [['kg', 'lb']] } },
  theme: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'system', validate: { isIn: [['system', 'light', 'dark']] } },
  weekly_minutes_goal: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 150 },
  height_cm: DataTypes.DOUBLE,
  target_weight_kg: DataTypes.DOUBLE,
  workout_time: { type: DataTypes.TEXT, allowNull: true },
  reminder_minutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 15 },
  is_admin: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  disabled_at: DataTypes.DATE,
}, { tableName: 'users' });
