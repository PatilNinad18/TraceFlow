import mongoose from "mongoose";
import { app } from "./app.js";
import { env } from "./config/env.js";
mongoose
  .connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
  .then(() =>
    app.listen(env.PORT, () =>
      console.log("TraceFlow API listening on " + env.PORT),
    ),
  )
  .catch(() => {
    console.error(
      "MongoDB connection failed. Check MONGODB_URI and database availability.",
    );
    process.exitCode = 1;
  });
