const BASE_ORIGINS = [
  "http://localhost:5173",
  "https://resync-liard.vercel.app",
];

const parseOrigin = (value) => {
  if (!value || typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
};

export const getAllowedOrigins = () => {
  const origins = new Set(BASE_ORIGINS);

  const frontendOrigin = parseOrigin(process.env.FRONTEND_URL);
  if (frontendOrigin) origins.add(frontendOrigin);

  if (process.env.CORS_ORIGINS) {
    for (const entry of process.env.CORS_ORIGINS.split(",")) {
      const parsed = parseOrigin(entry);
      if (parsed) origins.add(parsed);
    }
  }

  return Array.from(origins);
};
