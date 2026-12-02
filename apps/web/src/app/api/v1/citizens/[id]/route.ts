import { route, STAFF } from "@/server/http";
import { citizenPanel } from "@/server/services/control";

export const GET = route(STAFF, async ({ user, params }) => citizenPanel(user, params.id));
