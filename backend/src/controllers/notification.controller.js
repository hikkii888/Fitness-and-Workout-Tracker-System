import * as notificationService from '../services/notification.service.js';
import { badRequest } from '../utils/HttpError.js';
import { parseId } from '../utils/validation.js';

export async function list(request, response) {
  const preferences = await notificationService.getPreferences(request.user.id, request.query.timeZone);
  response.json({ ...await notificationService.listNotifications(request.user.id), preferences });
}

export async function savePreferences(request, response) {
  response.json(await notificationService.savePreferences(request.user.id, request.validated));
}

export async function markAllRead(request, response) {
  await notificationService.markAllRead(request.user.id);
  response.status(204).end();
}

export async function markRead(request, response) {
  const id = parseId(request.params.id);
  if (!id) throw badRequest('Notification id must be a positive integer.');
  await notificationService.markNotificationRead(request.user.id, id);
  response.status(204).end();
}
