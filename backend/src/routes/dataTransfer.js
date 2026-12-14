import { Router } from 'express';
import express from 'express';
import { exportCsv, importCsvRows, previewCsvImport } from '../controllers/dataTransferController.js';

const router = Router();
const parseCsvBody = express.text({ type: ['text/csv', 'application/csv'], limit: '1mb' });

router.get('/:entity/export', exportCsv);
router.post('/:entity/preview', parseCsvBody, previewCsvImport);
router.post('/:entity/import', parseCsvBody, importCsvRows);

export default router;
