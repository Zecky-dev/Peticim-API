import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { feedbackLimiter } from "../middleware/rateLimit.js";
import { createImageUpload } from "../middleware/upload.js";
import { MAX_FEEDBACK_IMAGES } from "../utils/schemas.js";
import { sendFeedback } from "../controllers/feedbackController.js";

const router = express.Router();

const upload = createImageUpload({ fields: 12, fieldSize: 8 * 1024 });

// Sıra önemli: önce kimlik, sonra limit (kullanıcı başına), en son dosya ayrıştırma
router.post("/", requireAuth, feedbackLimiter, upload.array("files", MAX_FEEDBACK_IMAGES), sendFeedback);

export default router;
