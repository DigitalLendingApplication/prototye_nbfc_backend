import { Router } from "express";
import { login, me } from "../controllers/authController";
import { authenticate } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { loginSchema } from "../services/authService";

const router = Router();

router.post("/login", validateBody(loginSchema), login);
router.get("/me", authenticate, me);

export default router;
