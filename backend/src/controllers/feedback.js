import * as feedbackService from '../services/feedback.js';

export async function list(request, response) {
  response.json(await feedbackService.listOwnFeedback(request.user.id));
}

export async function send(request, response) {
  response.status(201).json(await feedbackService.sendFeedback(request.user, request.validated));
}
