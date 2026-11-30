/**
 * Business facts supplied by the owner that are safe to ship before Settings are filled in.
 * Everything else (address, shop number, phones, hours) comes from Admin → Settings → Business
 * profile so the owner can edit it without a deployment. Nothing here is invented.
 */
export const BUSINESS_DEFAULTS = {
  name: "Rajesh Laptop Repairs",
  /** Google Maps location shared by the owner. */
  mapUrl: "https://maps.app.goo.gl/LfYufFwu4FvfvWzM6",
  /** Brands serviced, as listed by the owner. */
  brands: ["Dell", "HP", "Lenovo", "ASUS", "Acer", "MSI", "MacBook"],
} as const;
