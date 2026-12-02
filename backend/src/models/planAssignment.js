import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const PlanAssignment = sequelize.define('PlanAssignment', {
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  template_id: { type: DataTypes.TEXT, allowNull: false, references: { model: { tableName: 'admin_workout_plan_template', schema: 'public' }, key: 'id' } },
  assigned_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  assigned_at: DataTypes.DATE,
}, { tableName: 'user_plan_assignment', schema: 'public' });
