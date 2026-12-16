import Runbook from '../models/Runbook.js';
import { NotFoundError } from '../errors/AppError.js';

const notFound = (id) => new NotFoundError('RUNBOOK_NOT_FOUND', `Runbook ${id} was not found.`);

export async function listRunbooks({ service, page, limit }) {
  const filter = service ? { service } : {};
  const [items, total] = await Promise.all([
    Runbook.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Runbook.countDocuments(filter),
  ]);
  return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getRunbook(id) {
  const runbook = await Runbook.findById(id);
  if (!runbook) throw notFound(id);
  return runbook;
}

export function createRunbook(input) {
  return Runbook.create(input);
}

export async function updateRunbook(id, input) {
  const runbook = await getRunbook(id);
  runbook.set(input);
  return runbook.save();
}

export async function deleteRunbook(id) {
  if (!(await Runbook.findByIdAndDelete(id))) throw notFound(id);
}
