import { Router } from "express";
import { validate } from "../middleware/validate.middleware.js";
import { statsRateLimiters } from "../utils/rate-limit.util.js";
import { recordVisitSchema } from "../validators/stats.validator.js";
import { getVisitors, recordVisit } from "../controllers/stats.controller.js";

const router = Router();

router.get("/visitors", statsRateLimiters.getVisitors, getVisitors);
router.post("/visit", statsRateLimiters.recordVisit, validate(recordVisitSchema), recordVisit);

export default router;
