import { Router } from 'express';
import * as c from '../controllers/runbookController.js';
import { validateRequest as validate } from '../middleware/validateRequest.js';
import * as s from '../validators/runbookSchemas.js';

const router = Router();

router.get('/', validate(s.list), c.list);
router.post('/', validate(s.create), c.create);
router.get('/:id', validate(s.byId), c.getById);
router.patch('/:id', validate(s.update), c.update);
router.delete('/:id', validate(s.byId), c.remove);

export default router;
