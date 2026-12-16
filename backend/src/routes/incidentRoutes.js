import { Router } from 'express';
import * as c from '../controllers/incidentController.js';
import { validateRequest as validate } from '../middleware/validateRequest.js';
import * as s from '../validators/incidentSchemas.js';

const router = Router();

router.get('/', validate(s.list), c.list);
router.post('/', validate(s.create), c.create);
router.get('/metrics', validate(s.metrics), c.metrics); // must precede /:id
router.get('/:id', validate(s.byId), c.getById);
router.patch('/:id', validate(s.update), c.update);
router.patch('/:id/status', validate(s.status), c.changeStatus);
router.patch('/:id/checklist/:stepOrder', validate(s.checklist), c.setChecklistStep);
router.post('/:id/notes', validate(s.note), c.addNote);
router.get('/:id/postmortem', validate(s.byId), c.postmortem);

export default router;
