import { Router, Request, Response, NextFunction } from "express";
import multer = require("multer");
import { z } from "zod";
import { User } from "../models/User";
import { cloudinary } from "../lib/cloudinary";
import { requireAuthWithUser } from "../middleware/firebaseAuth";

const router: any = Router();

const MAX_DOC_SIZE = 10 * 1024 * 1024; // 10MB per identity document
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOC_SIZE },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type (${file.mimetype}). Allowed: JPG, PNG, WEBP, PDF.`));
    }
  },
});

const submitVerificationSchema = z.object({
  fullName: z.string().trim().min(2, "Full legal name is required").max(120),
  documentType: z.enum(["GOVERNMENT_ID", "PASSPORT", "DRIVERS_LICENSE", "BUSINESS_REGISTRATION", "TAX_ID"]),
  notes: z.string().trim().max(500).optional(),
});

// GET /api/verification/me — Get current user's private verification state
router.get(
  "/me",
  requireAuthWithUser,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = (req as any).dbUser;
      const verification = user.verification || {
        isVerified: false,
        status: "UNVERIFIED",
        documents: [],
      };

      res.json({
        success: true,
        data: {
          isVerified: Boolean(verification.isVerified),
          status: verification.status || "UNVERIFIED",
          fullName: verification.fullName || null,
          documentType: verification.documentType || null,
          notes: verification.notes || null,
          submittedAt: verification.submittedAt || null,
          reviewedAt: verification.reviewedAt || null,
          rejectionReason: verification.status === "REJECTED" ? verification.rejectionReason || null : null,
          documents: verification.documents || [],
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/verification/submit — Submit identity verification documents for admin review
router.post(
  "/submit",
  requireAuthWithUser,
  upload.array("documents", 3),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = (req as any).dbUser;
      const userId = (user._id || user.id).toString();

      if (user.verification?.isVerified && user.verification?.status === "VERIFIED") {
        res.status(400).json({
          success: false,
          error: "Your profile is already verified.",
        });
        return;
      }

      if (user.verification?.status === "PENDING") {
        res.status(400).json({
          success: false,
          error: "Your verification submission is already pending administrative review.",
        });
        return;
      }

      const parsed = submitVerificationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid verification submission data.",
        });
        return;
      }

      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        res.status(400).json({
          success: false,
          error: "Please upload at least one supporting identity document (JPG, PNG, WEBP, or PDF).",
        });
        return;
      }

      // Upload documents to a private/restricted Cloudinary folder
      const uploadedDocs = await Promise.all(
        files.map(async (file, idx) => {
          const sanitizedName = file.originalname
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .replace(/_{2,}/g, "_");
          const nameWithoutExt = sanitizedName.replace(/\.[^/.]+$/, "");
          const isPdf = file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");

          const result = await new Promise<any>((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream(
              {
                folder: `verdiqt/verification/${userId}`,
                resource_type: isPdf ? "raw" : "image",
                type: "authenticated",
                public_id: `${Date.now()}-${idx}-${nameWithoutExt}`,
              },
              (err, resUpload) => {
                if (err) reject(err);
                else resolve(resUpload);
              }
            );
            stream.end(file.buffer);
          });

          return {
            type: parsed.data.documentType,
            url: result.secure_url,
            fileName: file.originalname,
            publicId: result.public_id,
            uploadedAt: new Date(),
          };
        })
      );

      // Strictly enforce PENDING status and isVerified = false
      const updatedUser = await User.findByIdAndUpdate(
        userId,
        {
          $set: {
            "verification.isVerified": false,
            "verification.status": "PENDING",
            "verification.fullName": parsed.data.fullName,
            "verification.documentType": parsed.data.documentType,
            "verification.notes": parsed.data.notes || null,
            "verification.submittedAt": new Date(),
            "verification.reviewedAt": null,
            "verification.reviewedBy": null,
            "verification.rejectionReason": null,
            "verification.documents": uploadedDocs,
          },
        },
        { new: true }
      );

      res.status(201).json({
        success: true,
        data: {
          isVerified: false,
          status: "PENDING",
          submittedAt: updatedUser?.verification?.submittedAt,
          documentsCount: uploadedDocs.length,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
