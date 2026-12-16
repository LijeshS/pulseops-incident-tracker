import { z } from 'zod';

// Lowercased so that ids can be compared as strings against ObjectId#toString().
export const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId')
  .toLowerCase();
export const service = z.string().trim().toLowerCase().min(1);
export const person = z.string().trim().min(1).max(120);
export const idParams = z.object({ id: objectId });
export const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
