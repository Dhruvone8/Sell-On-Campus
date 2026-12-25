import { z } from "zod";

const DECIMAL_PRICE_REGEX = /^\d{1,8}(?:\.\d{1,2})?$/;
const INVALID_JSON = Symbol("INVALID_JSON");

const decimalPriceSchema = z
    .number({ message: "Price must be a valid number with up to 2 decimal places" })
    .finite("Price must be a finite number")
    .min(0, "Price must be 0 or greater")
    .max(99999999.99, "Price cannot exceed 99,999,999.99")
    .refine(
        (n) => DECIMAL_PRICE_REGEX.test(String(n)),
        "Price must have at most 2 decimal places"
    );

const parsePrice = (val: unknown) => {
    if (val === undefined) return undefined;
    if (typeof val === "number") return val;
    if (typeof val === "string") {
        const trimmed = val.trim();
        if (!trimmed || !DECIMAL_PRICE_REGEX.test(trimmed)) return NaN;
        return Number(trimmed);
    }
    // Reject null, booleans, arrays, objects instead of coercing to 0
    return NaN;
};

const requiredPriceSchema = z.preprocess(parsePrice, decimalPriceSchema);
const optionalPriceSchema = z.preprocess(parsePrice, decimalPriceSchema.optional());

const parseJsonField = (val: unknown) => {
    if (typeof val === "string") {
        try {
            return JSON.parse(val);
        } catch {
            return INVALID_JSON;
        }
    }
    return val;
};

const imageOrderItemSchema = z.discriminatedUnion("type", [
    z.object({
        type: z.literal("existing"),
        id: z.string().uuid("Image id must be a valid UUID"),
    }),
    z.object({
        type: z.literal("new"),
        index: z.number().int().min(0).max(4),
    }),
]);

export const createListingSchema = z.object({
    title: z.string().trim().min(3).max(50),
    description: z.string().trim().min(10).max(200),
    price: requiredPriceSchema,
    categoryId: z.string().uuid("Invalid category ID"),
    condition: z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]),
    brand: z.string().trim().max(20).optional(),
    model: z.string().trim().max(30).optional(),
    color: z.string().trim().max(15).optional(),
});

export const updateListingSchema = z.object({
    title: z.string().trim().min(3).max(50).optional(),
    description: z.string().trim().min(10).max(200).optional(),
    price: optionalPriceSchema,
    categoryId: z.string().uuid("Invalid category ID").optional(),
    condition: z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]).optional(),
    brand: z.preprocess((val) => (val === "" ? null : val), z.string().trim().max(20).nullable().optional()),
    color: z.preprocess((val) => (val === "" ? null : val), z.string().trim().max(15).nullable().optional()),
    model: z.preprocess((val) => (val === "" ? null : val), z.string().trim().max(30).nullable().optional()),
    deletedImageIds: z.preprocess(
        parseJsonField,
        z.array(z.string().uuid("Invalid image ID")).max(5).optional()
    ),
    imageOrder: z.preprocess(
        parseJsonField,
        z.array(imageOrderItemSchema).max(5).optional()
    ),
}).refine((data) => Object.keys(data).length > 0, { message: "At least one field must be provided" });

export const updateListingStatusSchema = z.object({
    status: z.enum(["ACTIVE", "RESERVED", "SOLD"]),
});

export const myListingsQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    status: updateListingStatusSchema.shape.status.optional(),
    search: z.string().trim().max(200).optional(),
});

export const listingQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    categoryId: z.string().uuid("Invalid category ID").optional(),
    category: z.string().trim().min(1).max(50).optional(),
    condition: z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]).optional(),
    minPrice: optionalPriceSchema,
    maxPrice: optionalPriceSchema,
    sort: z.enum(["newest", "oldest", "price_asc", "price_desc"]).default("newest"),
    search: z.string().trim().min(1).max(50).optional(),
}).refine(
    (data) =>
        data.minPrice === undefined ||
        data.maxPrice === undefined ||
        data.minPrice <= data.maxPrice,
    {
        message: "minPrice cannot be greater than maxPrice",
        path: ["minPrice"]
    }
);
