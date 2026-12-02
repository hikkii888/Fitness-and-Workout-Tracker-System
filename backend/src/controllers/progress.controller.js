import { exportAccount } from '../services/export.service.js';
import { getProgressBalance, getProgressStats } from '../services/progress.service.js';
import { searchFitnessData } from '../services/search.service.js';
import { readQueryString } from '../utils/validation.js';

export async function stats(request, response) {
  response.json(await getProgressStats(request.user.id));
}

export async function balance(request, response) {
  response.json(await getProgressBalance(request.user.id));
}

export async function search(request, response) {
  response.json(await searchFitnessData(request.user.id, readQueryString(request.query.q)));
}

export async function exportData(request, response) {
  const data = await exportAccount(request.user);
  response.setHeader('Content-Disposition', `attachment; filename="form-export-${data.exportedAt.slice(0, 10)}.json"`);
  response.setHeader('Cache-Control', 'no-store');
  response.json(data);
}
