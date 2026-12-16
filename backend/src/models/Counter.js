import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  { _id: String, seq: Number },
  { versionKey: false },
);

/** Atomically returns the next value of the named sequence; the first value is start + 1. */
counterSchema.statics.next = async function next(name, start) {
  const doc = await this.findOneAndUpdate(
    { _id: name },
    [{ $set: { seq: { $add: [{ $ifNull: ['$seq', start] }, 1] } } }],
    { upsert: true, returnDocument: 'after', updatePipeline: true },
  ).lean();
  return doc.seq;
};

export default mongoose.model('Counter', counterSchema);
