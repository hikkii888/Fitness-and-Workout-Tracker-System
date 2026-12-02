import * as catalogService from '../services/adminCatalog.service.js';
import * as clientService from '../services/adminClient.service.js';
import * as memberService from '../services/adminMember.service.js';
import * as systemService from '../services/adminSystem.service.js';
import * as announcementService from '../services/announcement.service.js';
import * as feedbackService from '../services/feedback.service.js';
import { getSettings } from '../services/settings.service.js';
import { FEEDBACK_STATUSES } from '../utils/constants.js';
import { badRequest } from '../utils/HttpError.js';
import { isNonEmptyString, parseId, readQueryString } from '../utils/validation.js';
import { readDate, readInt } from '../validators/admin.validator.js';
import { DEFAULT_SETTINGS } from '../validators/settings.validator.js';

// Overview, status, analytics
export async function overview(_request, response) {
  response.json(await clientService.getOverview());
}

export async function status(_request, response) {
  response.json(await systemService.getStatus());
}

export async function analytics(_request, response) {
  response.json(await systemService.getAnalytics());
}

// Exercise catalog
export async function listCatalog(_request, response) {
  response.json(await catalogService.listCatalog());
}

export async function createCatalogExercise(request, response) {
  response.status(201).json(await catalogService.createCatalogExercise(request.validated));
}

export async function updateCatalogExercise(request, response) {
  response.json(await catalogService.updateCatalogExercise(request.params.exerciseId, request.validated));
}

export async function deleteCatalogExercise(request, response) {
  await catalogService.deleteCatalogExercise(request.params.exerciseId);
  response.status(204).end();
}

export async function listCustomExercises(request, response) {
  response.json(await catalogService.listCustomExercises(readQueryString(request.query.q).toLowerCase()));
}

export async function deleteCustomExercise(request, response) {
  await catalogService.deleteMemberExercise(request.user, request.params.exerciseId);
  response.status(204).end();
}

// Clients and plan templates
export async function listPlans(_request, response) {
  response.json(await clientService.listPlanTemplates());
}

export async function listClients(_request, response) {
  response.json(await clientService.listClients());
}

export async function clientProgress(request, response) {
  const userId = parseId(request.params.id);
  if (!userId) throw badRequest('Client id must be a positive integer.');
  response.json(await clientService.getClientProgress(userId));
}

export async function assignPlan(request, response) {
  const userId = parseId(request.params.id);
  const { templateId } = request.body ?? {};
  if (!userId || !isNonEmptyString(templateId, 100)) throw badRequest('Provide a valid client id and workout plan template.');
  response.json(await clientService.assignPlan(userId, templateId.trim(), request.user.id));
}

// Members
export async function listMembers(request, response) {
  response.json(await memberService.listMembers({
    q: readQueryString(request.query.q),
    limit: readInt(request.query.limit, 25, 1, 100),
    offset: readInt(request.query.offset, 0, 0, 1_000_000),
  }));
}

export async function createMember(request, response) {
  response.status(201).json(await memberService.createMember(request.user, request.validated));
}

export async function getMember(request, response) {
  response.json(await memberService.getMember(request.params.id));
}

export async function updateMember(request, response) {
  response.json(await memberService.updateMember(request.user, request.params.id, request.validated));
}

export async function resetMemberPassword(request, response) {
  response.json(await memberService.resetMemberPassword(request.user, request.params.id));
}

export async function deleteMember(request, response) {
  await memberService.deleteMember(request.user, request.params.id);
  response.status(204).end();
}

// ExerciseAPI.dev usage and cache
export async function apiUsage(_request, response) {
  response.json(await systemService.getApiUsage());
}

export async function clearApiCache(request, response) {
  response.json(await systemService.clearApiCache(request.user));
}

// Settings
export function getAppSettings(_request, response) {
  response.json({ settings: getSettings(), defaults: DEFAULT_SETTINGS });
}

export async function updateAppSettings(request, response) {
  response.json({ settings: await systemService.updateSettings(request.user, request.validated), defaults: DEFAULT_SETTINGS });
}

// Audit log
export async function listAudit(request, response) {
  response.json(await systemService.listAudit({
    action: typeof request.query.action === 'string' ? request.query.action.slice(0, 60) : '',
    before: readDate(request.query.before),
    limit: readInt(request.query.limit, 50, 1, 100),
  }));
}

// Announcements
export async function listAnnouncements(_request, response) {
  response.json(await announcementService.listAnnouncements());
}

export async function createAnnouncement(request, response) {
  response.status(201).json(await announcementService.createAnnouncement(request.user, request.validated));
}

export async function updateAnnouncement(request, response) {
  response.json(await announcementService.updateAnnouncement(request.user, request.params.id, request.validated));
}

export async function deleteAnnouncement(request, response) {
  await announcementService.deleteAnnouncement(request.user, request.params.id);
  response.status(204).end();
}

// Member feedback
export async function listFeedback(request, response) {
  const { status: value } = request.query;
  response.json(await feedbackService.listFeedback(FEEDBACK_STATUSES.includes(value) ? value : null));
}

export async function updateFeedback(request, response) {
  response.json(await feedbackService.updateFeedback(request.user, request.params.id, request.validated));
}
