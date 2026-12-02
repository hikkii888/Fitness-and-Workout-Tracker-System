import { BodyMeasurement, BodyWeight } from '../models/index.js';
import { notFound } from '../utils/HttpError.js';
import { isValidDateKey } from '../utils/validation.js';
import { MEASUREMENT_FIELDS } from '../validators/body.validator.js';

const measurementColumns = Object.entries(MEASUREMENT_FIELDS).map(([key, [column]]) => [column, key]);

const listEntries = (Model, userId, columns) => Model.findAll({
  attributes: ['date', ...columns], where: { user_id: userId }, order: ['date'], raw: true,
});

const saveEntry = (Model, values) => Model.upsert(values, { conflictFields: ['user_id', 'date'] });

async function deleteEntry(Model, userId, date, message) {
  const changes = isValidDateKey(date) && await Model.destroy({ where: { user_id: userId, date } });
  if (!changes) throw notFound(message);
}

export const listBodyWeights = (userId) => listEntries(BodyWeight, userId, [['weight_kg', 'weightKg']]);
export async function saveBodyWeight(userId, date, { weightKg }) {
  await saveEntry(BodyWeight, { user_id: userId, date, weight_kg: weightKg });
  return { date, weightKg };
}
export const deleteBodyWeight = (userId, date) => deleteEntry(BodyWeight, userId, date, 'No body weight entry for that date.');

export const listBodyMeasurements = (userId) => listEntries(BodyMeasurement, userId, measurementColumns);
export async function saveBodyMeasurement(userId, date, values) {
  await saveEntry(BodyMeasurement, {
    user_id: userId, date, ...Object.fromEntries(measurementColumns.map(([column, key]) => [column, values[key]])),
  });
  return { date, ...values };
}
export const deleteBodyMeasurement = (userId, date) => deleteEntry(BodyMeasurement, userId, date, 'No measurements for that date.');
