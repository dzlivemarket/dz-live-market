import { z } from 'zod';

export const idSchema = z.string().trim().min(1).max(128);
export const localeSchema = z.enum(['fr', 'ar']);

export const productInputSchema = z.object({
  categoryId: idSchema,
  nameFr: z.string().trim().min(2).max(160),
  nameAr: z.string().trim().min(2).max(160).optional(),
  descriptionFr: z.string().trim().max(5000).optional(),
  descriptionAr: z.string().trim().max(5000).optional(),
  priceDzd: z.coerce.number().finite().positive().max(100000000),
  stock: z.coerce.number().int().min(0).max(1000000),
}).strict();

export const addressInputSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^(\\+213|0)(5|6|7)[0-9]{8}$/),
  street: z.string().trim().min(5).max(300),
  municipalityCode: idSchema,
  postalCode: z.string().trim().max(12).optional(),
}).strict();

export const createOrderInputSchema = z.object({
  addressId: idSchema,
  items: z.array(z.object({
    productId: idSchema,
    quantity: z.number().int().min(1).max(50),
  }).strict()).min(1).max(50),
  notes: z.string().trim().max(1000).optional(),
}).strict();

export type ProductInput = z.infer<typeof productInputSchema>;
export type AddressInput = z.infer<typeof addressInputSchema>;
export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;
