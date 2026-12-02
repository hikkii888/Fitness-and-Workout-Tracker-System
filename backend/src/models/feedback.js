import { DataTypes, literal } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Feedback = sequelize.define('Feedback', {
  id: { type: DataTypes.TEXT, primaryKey: true, defaultValue: literal('gen_random_uuid()::text') },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: { tableName: 'user', schema: 'auth' }, key: 'id' } },
  user_name: { type: DataTypes.TEXT, allowNull: false },
  user_email: { type: DataTypes.TEXT, allowNull: false },
  category: { type: DataTypes.TEXT, allowNull: false },
  message: { type: DataTypes.TEXT, allowNull: false },
  status: { type: DataTypes.TEXT, allowNull: false, defaultValue: 'open', validate: { isIn: [['open', 'in-progress', 'done']] } },
  reply: { type: DataTypes.TEXT, allowNull: true },
  replied_at: DataTypes.DATE,
  replied_by: { type: DataTypes.TEXT, allowNull: true },
  updated_at: DataTypes.DATE,
  created_at: DataTypes.DATE,
}, { tableName: 'feedback', schema: 'admin' });
