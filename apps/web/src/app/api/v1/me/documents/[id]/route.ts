import { route, PERSONAL } from "@/server/http";
import { getDocument } from "@/server/services/personal";

export const GET = route(PERSONAL, async ({ user, params }) => ({ document: await getDocument(user, params.id) }));
