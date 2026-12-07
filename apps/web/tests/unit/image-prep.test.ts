import { describe, expect, it } from "vitest";
import { sniffImageType } from "@/lib/data/image-prep";
import { validateUpload } from "@/lib/data/uploads";

const blob = (bytes: number[]) => new Blob([new Uint8Array([...bytes, ...new Array(16).fill(0)])]);

describe("camera photo format detection", () => {
  it("detects the real format regardless of the browser's label", async () => {
    expect(await sniffImageType(blob([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(await sniffImageType(blob([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
    expect(await sniffImageType(new Blob(["RIFF\u0000\u0000\u0000\u0000WEBPVP8 "]))).toBe("image/webp");
    expect(await sniffImageType(new Blob(["\u0000\u0000\u0000\u0018ftypheic0000"]))).toBe("image/heic");
    expect(await sniffImageType(new Blob(["hello world, not an image"]))).toBeNull();
  });
  it("accepts phone photos with empty or odd MIME types, rejects non-images", () => {
    expect(validateUpload(new File(["x"], "IMG_0001.jpg", { type: "" }), "image")).toBeNull();
    expect(validateUpload(new File(["x"], "photo", { type: "image/jpg" }), "image")).toBeNull();
    expect(validateUpload(new File(["x"], "IMG_1234.HEIC", { type: "" }), "image")).toBeNull();
    expect(validateUpload(new File(["x"], "report.pdf", { type: "application/pdf" }), "image")).toBe("validation.fileType");
  });
});
