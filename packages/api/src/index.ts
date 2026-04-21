import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import { app } from "@azure/functions";
import { chatHandler } from "./functions/chat";
import { getSessionHandler, createSessionHandler } from "./functions/sessions";
import { healthHandler } from "./functions/health";

app.setup({ enableHttpStream: true });

app.http("chat", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "chat",
  handler: chatHandler,
});

app.http("getSession", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "sessions/{id}",
  handler: getSessionHandler,
});

app.http("createSession", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "sessions",
  handler: createSessionHandler,
});

app.http("health", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "health",
  handler: healthHandler,
});
