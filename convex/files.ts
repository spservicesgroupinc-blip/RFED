"use node";

import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10MB

function decodeBase64DataUrl(
  input: string,
  allowedMimes: string[],
  fallbackMime: string
): { buffer: Buffer; mime: string } {
  let mime = fallbackMime;
  let b64 = input.trim();

  const match = b64.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    mime = match[1].toLowerCase().trim();
    b64 = match[2];
  }

  if (!allowedMimes.includes(mime)) {
    throw new ConvexError(`Unsupported file type: ${mime}`);
  }

  const buffer = Buffer.from(b64, "base64");
  if (!buffer.length) {
    throw new ConvexError("Empty file upload.");
  }

  return { buffer, mime };
}

export const uploadImage = action({
  args: {
    token: v.string(),
    base64Data: v.string(),
    fileName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.runQuery(internal.authInternal.verifySessionInternal, {
      token: args.token,
      requiredRole: "admin",
    });

    const fallbackMime = args.fileName?.toLowerCase().endsWith(".png")
      ? "image/png"
      : "image/jpeg";

    const { buffer, mime } = decodeBase64DataUrl(
      args.base64Data,
      ["image/jpeg", "image/jpg", "image/png", "image/webp"],
      fallbackMime
    );

    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      throw new ConvexError("Image exceeds 5MB limit.");
    }

    const blob = new Blob([new Uint8Array(buffer)], { type: mime });
    const storageId = await ctx.storage.store(blob);
    const url = await ctx.storage.getUrl(storageId);

    if (!url) {
      throw new ConvexError("Failed to generate storage URL.");
    }

    return { url, storageId: String(storageId) };
  },
});

export const savePdf = action({
  args: {
    token: v.string(),
    base64Data: v.string(),
    fileName: v.string(),
    estimateId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await ctx.runQuery(
      internal.authInternal.verifySessionInternal,
      { token: args.token, requiredRole: "admin" }
    );

    const { buffer } = decodeBase64DataUrl(
      args.base64Data,
      ["application/pdf"],
      "application/pdf"
    );

    if (buffer.byteLength > MAX_PDF_BYTES) {
      throw new ConvexError("PDF exceeds 10MB limit.");
    }

    const blob = new Blob([new Uint8Array(buffer)], { type: "application/pdf" });
    const storageId = await ctx.storage.store(blob);
    const url = await ctx.storage.getUrl(storageId);

    if (!url) {
      throw new ConvexError("Failed to generate PDF URL.");
    }

    if (args.estimateId) {
      await ctx.runMutation(internal.authInternal.attachPdfToEstimate, {
        companyId: session.companyId,
        estimateClientId: args.estimateId,
        pdfUrl: url,
      });
    }

    return { url, storageId: String(storageId) };
  },
});
