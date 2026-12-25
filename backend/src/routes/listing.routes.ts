import { Router } from 'express';
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate, validateParams, validateQuery, uuidParam } from "../middleware/validate.middleware.js";
import {
    createListing, getListingById, updateListing, updateListingStatus, getMyListings, getListings,
    getCategories, deleteListing
} from "../controllers/listing.controller.js";
import {
    createListingSchema, updateListingSchema, updateListingStatusSchema, myListingsQuerySchema, listingQuerySchema
} from "../validators/listing.validator.js"
import { uploadListingImages } from "../middleware/upload.middleware.js";
import { listingRateLimiters } from "../utils/rate-limit.util.js";

const router = Router();

const listingIdParam = validateParams(uuidParam("id"));

router.get("/", validateQuery(listingQuerySchema), getListings);
router.get("/me", requireAuth, validateQuery(myListingsQuerySchema), getMyListings);
router.get("/categories", getCategories);
router.get("/:id", listingIdParam, getListingById);
router.post("/", requireAuth, listingRateLimiters.createListing, uploadListingImages, validate(createListingSchema), createListing);
router.patch("/:id", requireAuth, listingIdParam, uploadListingImages, validate(updateListingSchema), updateListing);
router.patch("/:id/status", requireAuth, listingIdParam, validate(updateListingStatusSchema), updateListingStatus);
router.delete("/:id", requireAuth, listingIdParam, deleteListing);

export default router;
