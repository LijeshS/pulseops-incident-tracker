import * as incidents from '../services/incidentService.js';
import { generatePostmortem } from '../services/postmortemService.js';

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

export async function list(req, res) {
  const { items, meta } = await incidents.listIncidents(req.validated.query);
  res.json({ success: true, data: items, meta });
}

export async function metrics(req, res) {
  ok(res, await incidents.getMetrics(req.validated.query));
}

export async function getById(req, res) {
  ok(res, await incidents.getIncident(req.validated.params.id));
}

export async function create(req, res) {
  ok(res, await incidents.createIncident(req.validated.body), 201);
}

export async function update(req, res) {
  ok(res, await incidents.updateIncident(req.validated.params.id, req.validated.body));
}

export async function changeStatus(req, res) {
  ok(res, await incidents.changeStatus(req.validated.params.id, req.validated.body));
}

export async function setChecklistStep(req, res) {
  const { id, stepOrder } = req.validated.params;
  ok(res, await incidents.setChecklistStep(id, stepOrder, req.validated.body));
}

export async function addNote(req, res) {
  ok(res, await incidents.addNote(req.validated.params.id, req.validated.body), 201);
}

export async function postmortem(req, res) {
  const incident = await incidents.getIncident(req.validated.params.id);
  const { filename, markdown } = generatePostmortem(incident);
  res
    .set('Content-Disposition', `attachment; filename="${filename}"`)
    .type('text/markdown; charset=utf-8')
    .send(markdown);
}
