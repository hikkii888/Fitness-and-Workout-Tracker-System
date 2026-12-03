import { Announcement } from './announcement.js';
import { ApiUsage } from './apiUsage.js';
import { AuditLog } from './auditLog.js';
import { BodyMeasurement } from './bodyMeasurement.js';
import { BodyWeight } from './bodyWeight.js';
import { Challenge } from './challenge.js';
import { Event } from './event.js';
import { Exercise } from './exercise.js';
import { ExerciseApiCache } from './exerciseApiCache.js';
import { FavoriteExercise } from './favoriteExercise.js';
import { Feedback } from './feedback.js';
import { FitnessProfile } from './fitnessProfile.js';
import { Notification } from './notification.js';
import { NotificationPreference } from './notificationPreference.js';
import { PlanAssignment } from './planAssignment.js';
import { PlanExercise } from './planExercise.js';
import { PlanTemplate } from './planTemplate.js';
import { Routine } from './routine.js';
import { Session } from './session.js';
import { Setting } from './setting.js';
import { User } from './user.js';
import { Workout } from './workout.js';
import { WorkoutExercise } from './workoutExercise.js';
import { WorkoutPlan } from './workoutPlan.js';
import { WorkoutSet } from './workoutSet.js';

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
