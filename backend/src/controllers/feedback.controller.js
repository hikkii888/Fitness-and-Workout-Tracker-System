import * as feedbackService from '../services/feedback.service.js';

export function checkEnabled(_request, _response, next) {
  feedbackService.checkFeedbackEnabled();
  next();
}

export async function list(request, response) {
  response.json(await feedbackService.listOwnFeedback(request.user.id));
}

export async function send(request, response) {
  response.status(201).json(await feedbackService.sendFeedback(request.user, request.validated));
}
