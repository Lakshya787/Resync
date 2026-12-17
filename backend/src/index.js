import "dotenv/config";  // MUST be first line. No code above this.

const REQUIRED_ENV_VARS = ["JWT_SECRET", "MONGODB_URI", "GEMINI_API_KEY"];
for (const key of REQUIRED_ENV_VARS) {
  if (!process.env[key] || !process.env[key].trim()) {
    console.error(`FATAL: ${key} environment variable is required.`);
    process.exit(1);
  }
}

if (!process.env.FRONTEND_URL || !process.env.BREVO_API_KEY) {
  console.warn("WARN: FRONTEND_URL or BREVO_API_KEY is not set; email features will not work.");
}

const [{ default: mongoose }, { default: connectDB }, { app }] = await Promise.all([
  import("mongoose"),
  import("./db/index.js"),
  import("./app.js"),
]);

const port = Number(process.env.PORT) || 8000;

connectDB()
  .then(() => {
    const server = app.listen(port, "0.0.0.0", () => {
      console.log(`⚙️ Server is running at port : ${port}`);
    });

    server.on("error", (err) => {
      console.error("Server failed to start:", err);
      process.exit(1);
    });

    const shutdown = async (signal) => {
      console.log(`Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        try {
          await mongoose.connection.close();
        } finally {
          process.exit(0);
        }
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  })
  .catch((err) => {
    console.error("MONGO db connection failed !!!", err);
    process.exit(1);
  });
