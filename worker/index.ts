import app from "vinext/server/fetch-handler";
import { handleRoom, type RoomEnv } from "./rooms";

export default {
  async fetch(request: Request, env: RoomEnv, ctx: ExecutionContext) {
    if (new URL(request.url).pathname !== "/api/room") return app.fetch(request, env, ctx);
    try {
      return await handleRoom(request, env, ctx);
    } catch (error) {
      console.error("Room request failed", error instanceof Error ? error.message : "Unknown error");
      return Response.json({ error: "The room service hit a problem. Try again." }, { status: 500 });
    }
  },
};
