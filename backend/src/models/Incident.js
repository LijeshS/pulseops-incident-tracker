import mongoose from 'mongoose';
import { ACTIONS, SEVERITIES, STATUS, STATUSES } from '../domain/constants.js';
import Counter from './Counter.js';

const checklistStepSchema = new mongoose.Schema(
  {
    stepOrder: { type: Number, required: true },
    instruction: { type: String, required: true },
    commandHint: { type: String, default: '' },
    completed: { type: Boolean, required: true, default: false },
    completedAt: { type: Date, default: null },
  },
  { _id: false },
);

const timelineEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, enum: ACTIONS },
    note: { type: String, default: '', maxlength: 5000 },
    author: { type: String, required: true, trim: true, maxlength: 120 },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const incidentSchema = new mongoose.Schema(
  {
    incidentCode: { type: String, required: true, unique: true, immutable: true },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    service: { type: String, required: true, trim: true, lowercase: true, index: true },
    severity: { type: String, required: true, enum: SEVERITIES },
    status: { type: String, required: true, enum: STATUSES, default: STATUS.OPEN },
    commander: { type: String, required: true, trim: true, maxlength: 120 },
    runbookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Runbook', default: null },
    checklistProgress: { type: [checklistStepSchema], default: [] },
    timeline: { type: [timelineEntrySchema], default: [] },
    rootCause: {
      type: String,
      default: null,
      maxlength: 10000,
      required() {
        return this.status === STATUS.RESOLVED;
      },
    },
    mitigatedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

incidentSchema.index({ status: 1, severity: 1, createdAt: -1 });

incidentSchema.pre('validate', async function assignIncidentCode() {
  if (this.isNew && !this.incidentCode) {
    this.incidentCode = `INC-${await Counter.next('incidentCode', 1000)}`;
  }
});

export default mongoose.model('Incident', incidentSchema);
