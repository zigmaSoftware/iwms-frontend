/**
 * Turns a DRF error response ({"field": ["msg"], ...} or {"detail": "msg"})
 * into one readable line, so a validation message from the server (e.g.
 * "Not enough stock ...") reaches the user instead of a generic error.
 */
export const apiErrorMessage = (error: any, fallback: string): string => {
  const data = error?.response?.data;
  if (typeof data === "string" && data.trim() && !data.trim().startsWith("<")) return data.trim();
  if (data && typeof data === "object") {
    const text = Object.values(data).flat().map(String).join(" ").trim();
    if (text) return text;
  }
  return fallback;
};
