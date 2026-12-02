import { Announcement } from './announcement.model.js';
import { ApiUsage } from './apiUsage.model.js';
import { AuditLog } from './auditLog.model.js';
import { BodyMeasurement } from './bodyMeasurement.model.js';
import { BodyWeight } from './bodyWeight.model.js';
import { Challenge } from './challenge.model.js';
import { Event } from './event.model.js';
import { Exercise } from './exercise.model.js';
import { ExerciseApiCache } from './exerciseApiCache.model.js';
import { FavoriteExercise } from './favoriteExercise.model.js';
import { Feedback } from './feedback.model.js';
import { FitnessProfile } from './fitnessProfile.model.js';
import { Notification } from './notification.model.js';
import { NotificationPreference } from './notificationPreference.model.js';
import { PlanAssignment } from './planAssignment.model.js';
import { PlanExercise } from './planExercise.model.js';
import { PlanTemplate } from './planTemplate.model.js';
import { Routine } from './routine.model.js';
import { Session } from './session.model.js';
import { Setting } from './setting.model.js';
import { User } from './user.model.js';
import { Workout } from './workout.model.js';
import { WorkoutExercise } from './workoutExercise.model.js';
import { WorkoutPlan } from './workoutPlan.model.js';
import { WorkoutSet } from './workoutSet.model.js';

// Relationships. The database enforces them too (see migrations/).
const owned = { foreignKey: 'user_id', onDelete: 'CASCADE' };
for (const Model of [Session, FavoriteExercise, PlanExercise, Workout, BodyWeight, BodyMeasurement, Challenge, Routine,
  Notification, Feedback, Event]) {
  User.hasMany(Model, owned);
  Model.belongsTo(User, owned);
}
for (const Model of [FitnessProfile, WorkoutPlan, PlanAssignment, NotificationPreference]) {
  User.hasOne(Model, owned);
  Model.belongsTo(User, owned);
}
User.hasMany(Exercise, { foreignKey: 'owner_id', onDelete: 'CASCADE' });
Exercise.belongsTo(User, { as: 'owner', foreignKey: 'owner_id' });
for (const Model of [FavoriteExercise, PlanExercise]) {
  Exercise.hasMany(Model, { foreignKey: 'exercise_id', onDelete: 'CASCADE' });
  Model.belongsTo(Exercise, { foreignKey: 'exercise_id' });
}
PlanTemplate.hasMany(PlanAssignment, { foreignKey: 'template_id' });
PlanAssignment.belongsTo(PlanTemplate, { as: 'template', foreignKey: 'template_id' });
PlanAssignment.belongsTo(User, { as: 'assigner', foreignKey: 'assigned_by', onDelete: 'SET NULL' });
AuditLog.belongsTo(User, { as: 'admin', foreignKey: 'admin_id', onDelete: 'SET NULL' });
Workout.hasMany(WorkoutExercise, { as: 'exercises', foreignKey: 'session_id', onDelete: 'CASCADE' });
WorkoutExercise.belongsTo(Workout, { foreignKey: 'session_id' });
WorkoutExercise.hasMany(WorkoutSet, { as: 'sets', foreignKey: 'session_exercise_id', onDelete: 'CASCADE' });
WorkoutSet.belongsTo(WorkoutExercise, { foreignKey: 'session_exercise_id' });

export {
  Announcement,
  ApiUsage,
  AuditLog,
  BodyMeasurement,
  BodyWeight,
  Challenge,
  Event,
  Exercise,
  ExerciseApiCache,
  FavoriteExercise,
  Feedback,
  FitnessProfile,
  Notification,
  NotificationPreference,
  PlanAssignment,
  PlanExercise,
  PlanTemplate,
  Routine,
  Session,
  Setting,
  User,
  Workout,
  WorkoutExercise,
  WorkoutPlan,
  WorkoutSet,
};
