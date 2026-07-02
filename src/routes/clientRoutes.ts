import { Router } from "express";
import {
  createClient,
  getClient,
  listClients,
  listDocuments,
  updateClient,
  uploadDocument,
} from "../controllers/clientController";
import { authenticate } from "../middleware/auth";
import { upload } from "../middleware/upload";
import { validateBody } from "../middleware/validate";
import {
  createClientSchema,
  updateClientSchema,
} from "../services/clientService";

const router = Router();

router.use(authenticate);

router.post("/", validateBody(createClientSchema), createClient);
router.get("/", listClients);
router.get("/:id", getClient);
router.put("/:id", validateBody(updateClientSchema), updateClient);
router.get("/:id/documents", listDocuments);
router.post(
  "/:id/documents",
  upload.single("file"),
  uploadDocument
);

export default router;
