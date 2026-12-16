import * as runbooks from '../services/runbookService.js';

export async function list(req, res) {
  const { items, meta } = await runbooks.listRunbooks(req.validated.query);
  res.json({ success: true, data: items, meta });
}

export async function getById(req, res) {
  res.json({ success: true, data: await runbooks.getRunbook(req.validated.params.id) });
}

export async function create(req, res) {
  res.status(201).json({ success: true, data: await runbooks.createRunbook(req.validated.body) });
}

export async function update(req, res) {
  const data = await runbooks.updateRunbook(req.validated.params.id, req.validated.body);
  res.json({ success: true, data });
}

export async function remove(req, res) {
  await runbooks.deleteRunbook(req.validated.params.id);
  res.status(204).end();
}
