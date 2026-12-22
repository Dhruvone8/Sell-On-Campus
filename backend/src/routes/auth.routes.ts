import { Router } from "express";
import {
    requestRegistrationOtp, verifyRegistrationOtp, register, login, refreshAccessToken, logout,
    requestPasswordResetOtp, verifyPasswordResetOtp, resetPassword
} from "../controllers/auth.controller.js";
import { authRateLimiters } from "../utils/rate-limit.util.js";
import { validate } from "../middleware/validate.middleware.js";
import {
    requestRegistrationOtpSchema,
    verifyRegistrationOtpSchema,
    registerSchema,
    loginSchema,
    logoutSchema,
    requestPasswordResetOtpSchema,
    verifyPasswordResetOtpSchema,
    resetPasswordSchema,
} from "../validators/auth.validator.js";

const router = Router();

router.post("/register/request-otp", authRateLimiters.otpRequest, validate(requestRegistrationOtpSchema), requestRegistrationOtp);
router.post("/register/verify-otp", authRateLimiters.otpVerify, validate(verifyRegistrationOtpSchema), verifyRegistrationOtp);
router.post("/register", authRateLimiters.register, validate(registerSchema), register);
router.post("/login", authRateLimiters.login, validate(loginSchema), login);
router.post("/refresh", authRateLimiters.refresh, refreshAccessToken);
router.post("/logout", validate(logoutSchema), logout);
router.post("/forgot-password", authRateLimiters.forgotPassword, validate(requestPasswordResetOtpSchema), requestPasswordResetOtp);
router.post("/forgot-password/verify-otp", authRateLimiters.forgotPasswordVerify, validate(verifyPasswordResetOtpSchema), verifyPasswordResetOtp);
router.post("/reset-password", authRateLimiters.resetPassword, validate(resetPasswordSchema), resetPassword);

export default router;
