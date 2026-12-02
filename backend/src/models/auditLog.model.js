import { DataTypes, literal } from 'sequelize';
import { sequelize } from '../config/database.js';

export const AuditLog = sequelize.define('AuditLog', {
  id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: literal('gen_random_uuid()::text') },
  at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  action: { type: DataTypes.TEXT, allowNull: false },
  admin_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  admin_email: { type: DataTypes.TEXT, allowNull: false },
  target: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
  details: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
}, { tableName: 'audit_logs', timestamps: false });
