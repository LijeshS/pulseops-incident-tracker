import mongoose from 'mongoose';
import { SEVERITIES } from '../domain/constants.js';

const stepSchema = new mongoose.Schema(
  {
    stepOrder: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'stepOrder must be an integer' },
    },
    instruction: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
    commandHint: { type: String, default: '', maxlength: 2000 },
  },
  { _id: false },
);

const runbookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
    service: { type: String, required: true, trim: true, lowercase: true, index: true },
    severityDefault: { type: String, required: true, enum: SEVERITIES },
    steps: {
      type: [stepSchema],
      validate: [
        { validator: (steps) => steps.length >= 1, message: 'A runbook needs at least one step' },
        {
          validator: (steps) => new Set(steps.map((s) => s.stepOrder)).size === steps.length,
          message: 'stepOrder must be unique within a runbook',
        },
      ],
    },
  },
  { timestamps: true },
);

runbookSchema.pre('save', function sortSteps() {
  this.steps.sort((a, b) => a.stepOrder - b.stepOrder);
});

export default mongoose.model('Runbook', runbookSchema);
