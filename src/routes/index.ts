import { Router } from "express";
import authRoutes from "./authRoutes";
import clientRoutes from "./clientRoutes";
import healthRoutes from "./healthRoutes";
import loanProductRoutes from "./loanProductRoutes";
import loanRoutes from "./loanRoutes";
import dashboardRoutes from "./dashboardRoutes";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/clients", clientRoutes);
router.use("/loan-products", loanProductRoutes);
router.use("/loans", loanRoutes);
router.use("/dashboard", dashboardRoutes);

export default router;
