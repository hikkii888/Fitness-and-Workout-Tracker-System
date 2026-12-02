import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from '../utils/constants.js';
import { isText } from '../utils/validation.js';

export function validateFeedback(body) {
  const { category, message } = body;
  if (!FEEDBACK_CATEGORIES.includes(category)) return { error: `Category must be one of: ${FEEDBACK_CATEGORIES.join(', ')}.` };
  if (!isText(message, 5, 2000)) return { error: 'Message must be 5 to 2000 characters.' };
  return { value: { category, message: message.trim() } };
}
validateFeedback.fields = ['category', 'message'];

export function validateFeedbackUpdate(body) {
  const { status, reply } = body;
  if ((status !== undefined && !FEEDBACK_STATUSES.includes(status)) || (reply !== undefined && reply !== null && !isText(reply, 0, 2000))
    || (status === undefined && reply === undefined)) {
    return { error: `Send a status (${FEEDBACK_STATUSES.join(', ')}) and/or a reply up to 2000 characters.` };
  }
  return { value: { status, reply: typeof reply === 'string' ? reply.trim() : reply } };
}
validateFeedbackUpdate.fields = ['status', 'reply'];
