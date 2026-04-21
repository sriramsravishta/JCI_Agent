import { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { createSession, getSession } from "../services/sessionStore";

export async function getSessionHandler(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  const id = request.params.id;
  if (!id) {
    return { status: 400, jsonBody: { error: "Session ID is required" } };
  }

  try {
    const session = await getSession(id);
    if (!session) {
      return { status: 404, jsonBody: { error: "Session not found" } };
    }
    return { status: 200, jsonBody: session };
  } catch (err) {
    return { status: 500, jsonBody: { error: "Internal server error" } };
  }
}

export async function createSessionHandler(
  request: HttpRequest,
  _context: InvocationContext
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as {
      department?: string;
      userRole?: string;
    };
    const sessionId = await createSession(body.department, body.userRole);
    return { status: 201, jsonBody: { sessionId } };
  } catch (err) {
    return { status: 500, jsonBody: { error: "Internal server error" } };
  }
}
