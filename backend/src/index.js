import "dotenv/config";  // MUST be first line. No code above this.

if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
  console.error("FATAL: JWT_SECRET environment variable is required.");
  process.exit(1);
}

const [{ default: connectDB }, { app }] = await Promise.all([
  import("./db/index.js"),
  import("./app.js"),
]);

connectDB()
  .then(() => {
    app.listen(process.env.PORT || 8000,"0.0.0.0", () => {
      console.log(`⚙️ Server is running at port : ${process.env.PORT}`);
      
    });
  })
  .catch((err) => {
    console.log("MONGO db connection failed !!! ", err);
  });
