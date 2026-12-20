import { z } from 'zod';

const code = z.string().trim().min(1).max(12);

export const sellerApplicationSchema = z.object({
  shopNameFr: z.string().trim().min(2).max(120),
  shopNameAr: z.string().trim().min(2).max(120).optional(),
  descriptionFr: z.string().trim().max(3000).optional(),
  descriptionAr: z.string().trim().max(3000).optional(),
  wilayaCode: code,
  municipalityCode: code,
}).strict();

export type SellerApplicationInput = z.infer<typeof sellerApplicationSchema>;
